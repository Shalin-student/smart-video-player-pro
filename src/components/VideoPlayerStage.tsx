import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Bookmark as BookmarkIcon,
  Camera,
  Captions,
  CheckCircle2,
  Flame,
  FolderKey,
  FolderOpen,
  GripHorizontal,
  Maximize,
  Maximize2,
  Menu,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  PanelRightClose,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Sparkles,
  Trophy,
  Upload,
  Volume1,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  Bookmark,
  BookmarkTag,
  LoopMode,
  PdfQueueItem,
  PlayerSettings,
  Playlist,
  SubtitleTrack,
  VideoItem,
  WhiteboardPage,
} from '../types/player';
import { VideoAudioEngine } from '../lib/audioEngine';
import { AdaptivePaceTracker, AdaptivePaceZone, snapYouTubePlaybackRate } from '../lib/adaptivePace';
import { LookupLang } from '../lib/conceptLookup';
import { extractAudioWaveformPeaks } from '../lib/waveform';
import {
  bindMediaSessionHandlers,
  updateMediaSessionMetadata,
  updateMediaSessionPosition,
} from '../lib/mediaSession';
import { loadYouTubeIframeApi, YTPlayerInstance } from '../lib/youtubeBridge';
import { supportsFileSystemAccess } from '../lib/fsHandles';
import { parseSubtitleFilename } from '../lib/subtitleMatcher';
import { formatTime, generateId } from '../utils/format';
import { findActiveCue, findNextCue, parseSubtitleText } from '../utils/subtitles';
import { CaptionOverlay } from './CaptionOverlay';
import { DigitalClock } from './DigitalClock';
import { InspectorPanel, InspectorTab, StudyTimerState } from './InspectorPanel';
import { SleepBreakOverlay } from './SleepBreakOverlay';
import { FullscreenNotebookOverlay } from './FullscreenNotebookOverlay';
import {
  PauseBottomStudioBar,
  PausePaintLayer,
  PauseTopStudioRibbon,
  VideoFrameRect,
  usePauseStudySession,
} from './PauseStudyOverlay';

export interface VideoPlayerController {
  seekTo: (seconds: number) => void;
  togglePlay: () => void;
  play: () => void;
  pause: () => void;
  getCurrentTime: () => number;
  captureThumbnail: () => string | undefined;
  takeScreenshot: (burnSubtitles?: boolean) => void;
  setAbRange: (a: number | null, b: number | null) => void;
  getAudioBars: () => number[];
  exportAbClip: () => void;
}

interface VideoPlayerStageProps {
  playlist: Playlist;
  video: VideoItem | null;
  playlistName: string;
  streakCount: number;
  skipIntroSeconds?: number;
  skipOutroSeconds?: number;
  hasPersistentFolder?: boolean;
  miniMode?: boolean;
  miniSize?: 'compact' | 'medium';
  onMiniDragStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onMiniDragReset?: () => void;
  shortcutsDisabled?: boolean;
  pendingSeekRef?: React.MutableRefObject<number | null>;
  bookmarks: Bookmark[];
  pdfQueue: PdfQueueItem[];
  settings: PlayerSettings;
  theaterMode: boolean;
  showLeftPanel: boolean;
  loopMode: LoopMode;
  abRange: { a: number | null; b: number | null };
  studyTimer: StudyTimerState;
  onToggleTimerRun: () => void;
  onResetTimer: () => void;
  onSelectTimerMinutes: (minutes: number) => void;
  onToggleTimerPauseOnEnd: (pauseOnEnd: boolean) => void;
  sleepBreakDurationMin?: number | null;
  onSleepBreakStayPaused?: () => void;
  onSleepBreakResume?: () => void;
  onSleepBreakExtend15?: () => void;
  controllerRef: React.MutableRefObject<VideoPlayerController | null>;
  onUpdateSettings: (updater: (prev: PlayerSettings) => PlayerSettings) => void;
  onToggleTheater: () => void;
  onToggleLeftPanel: () => void;
  onBumpHeatmap: (videoId: string, timeSec: number, durSec: number, weight?: number) => void;
  onToggleMiniSize?: () => void;
  onActivateMiniFallback?: () => void;
  onCycleLoopMode: () => void;
  onSetAbRange: (next: { a: number | null; b: number | null }) => void;
  onVideoProgress: (videoId: string, position: number, duration: number, deltaWatchSec: number, speed: number) => void;
  onVideoEnded: () => void;
  onPrevVideo: () => void;
  onNextVideo: () => void;
  onSaveBookmarkNote: (data: { timestamp: number; title: string; note: string; tag: BookmarkTag; thumbnail?: string }) => void;
  onUpdateBookmark: (id: string, patch: { title: string; note: string; tag: BookmarkTag }) => void;
  onDeleteBookmark: (id: string) => void;
  onQueuePdfCaptures: (items: Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>[]) => void;
  onDeletePdfQueueItem: (id: string) => void;
  onExportCombinedPdf: (extraCaptures?: Omit<PdfQueueItem, 'id' | 'videoId' | 'playlistId' | 'createdAt'>[]) => void;
  onToggleComplete: (videoId: string) => void;
  onRegrantFolderAccess: () => void;
  onChooseFolder: () => void;
  reconnectBusy: boolean;
  onUnlockLocalFile?: (videoId: string) => void;
  onLocalMediaDisconnected?: (videoId: string) => void;
  onExpandFromMini: () => void;
  onCloseMini: () => void;
  onDropFiles: (files: FileList) => void;
  onOpenImportModal: () => void;
  onOpenShortcuts: () => void;
  onOpenQuickMenu?: () => void;
  onUpdateVideoTitle?: (videoId: string, title: string) => void;
  onAddSubtitleTrack?: (videoId: string, track: SubtitleTrack) => void;
  onSelectSubtitleTrack?: (videoId: string, trackId: string | undefined) => void;
  onBulkImportSubtitles?: (files: FileList | File[]) => void;
  onPickBulkSubtitleFolder?: () => void;
  onSaveWhiteboardPages?: (videoId: string, pages: WhiteboardPage[]) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'info') => void;
  playlistStats?: { index: number; total: number; completed: number; pct: number };
  onTimeUpdateExternal: (time: number, duration: number, playing: boolean) => void;
  onPauseStudioChange?: (active: boolean) => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

const CONFETTI_PIECES = Array.from({ length: 34 }, (_, i) => ({
  id: i,
  symbol: ['🌸', '🌺', '🌼', '🌷', '✨', '🌹'][i % 6],
  leftPct: Math.round(((i + 0.5) / 34) * 100),
  driftX: (i % 2 === 0 ? 1 : -1) * (18 + (i % 5) * 16),
  rot: (i % 2 === 0 ? 1 : -1) * (200 + (i % 6) * 55),
  delay: (i % 10) * 0.14,
  duration: 2.8 + (i % 5) * 0.38,
  size: 18 + (i % 4) * 6,
}));

// Authentic YouTube-style crisp vector icons for Theater & Fullscreen controls
const YtTheaterIcon: React.FC<{ active?: boolean }> = ({ active }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    {active ? (
      <rect x="4" y="6" width="16" height="12" rx="1.8" stroke="currentColor" strokeWidth="2.1" />
    ) : (
      <rect x="2.5" y="5" width="19" height="14" rx="2" stroke="currentColor" strokeWidth="2.1" />
    )}
  </svg>
);

const YtFullscreenIcon: React.FC<{ active?: boolean }> = ({ active }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    {active ? (
      <path
        d="M8 3.5V8H3.5M16 3.5V8H20.5M8 20.5V16H3.5M16 20.5V16H20.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ) : (
      <path
        d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )}
  </svg>
);

const YtVolumeIcon: React.FC<{ muted: boolean; volume: number; size?: number }> = ({ muted, volume, size = 20 }) => {
  if (muted || volume === 0) return <VolumeX size={size} />;
  if (volume < 0.5) return <Volume1 size={size} />;
  return <Volume2 size={size} />;
};

export const VideoPlayerStage: React.FC<VideoPlayerStageProps> = ({
  playlist,
  video,
  playlistName,
  streakCount,
  skipIntroSeconds = 0,
  skipOutroSeconds = 0,
  hasPersistentFolder = false,
  miniMode = false,
  miniSize = 'compact',
  onMiniDragStart,
  onMiniDragReset,
  shortcutsDisabled = false,
  pendingSeekRef,
  bookmarks,
  pdfQueue,
  settings,
  theaterMode,
  showLeftPanel,
  loopMode,
  abRange,
  studyTimer,
  onToggleTimerRun,
  onResetTimer,
  onSelectTimerMinutes,
  onToggleTimerPauseOnEnd,
  sleepBreakDurationMin = null,
  onSleepBreakStayPaused,
  onSleepBreakResume,
  onSleepBreakExtend15,
  controllerRef,
  onUpdateSettings,
  onToggleTheater,
  onToggleLeftPanel: _onToggleLeftPanel,
  onBumpHeatmap,
  onToggleMiniSize,
  onActivateMiniFallback,
  onCycleLoopMode,
  onSetAbRange,
  onVideoProgress,
  onVideoEnded,
  onPrevVideo,
  onNextVideo,
  onSaveBookmarkNote,
  onUpdateBookmark,
  onDeleteBookmark,
  onQueuePdfCaptures,
  onDeletePdfQueueItem,
  onExportCombinedPdf,
  onToggleComplete,
  onRegrantFolderAccess,
  onChooseFolder,
  reconnectBusy,
  onUnlockLocalFile,
  onLocalMediaDisconnected,
  onExpandFromMini,
  onCloseMini,
  onDropFiles,
  onOpenImportModal,
  onOpenShortcuts,
  onOpenQuickMenu,
  onUpdateVideoTitle,
  onAddSubtitleTrack,
  onSelectSubtitleTrack,
  onBulkImportSubtitles,
  onPickBulkSubtitleFolder,
  onSaveWhiteboardPages,
  onNotify,
  onTimeUpdateExternal,
  onPauseStudioChange,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const ytFallbackIframeRef = useRef<HTMLIFrameElement | null>(null);
  const desiredRateRef = useRef<number>(settings.playbackRate);
  const adaptiveRateRef = useRef<number>(settings.playbackRate);
  const [videoFrameRect, setVideoFrameRect] = useState<VideoFrameRect | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const audioEngineRef = useRef<VideoAudioEngine | null>(null);
  const getAudioEngine = useCallback(() => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new VideoAudioEngine();
    }
    return audioEngineRef.current;
  }, []);

  useEffect(() => {
    return () => {
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;
  const [notebookMode, setNotebookMode] = useState(false);
  const [notebookPipOpen, setNotebookPipOpen] = useState(true);
  const [notebookPipSize, setNotebookPipSize] = useState<'minimized' | 'normal' | 'maximized'>('normal');
  const [notebookPipPos, setNotebookPipPos] = useState<{ x: number; y: number } | null>(null);
  const [notebookPipDragging, setNotebookPipDragging] = useState(false);
  const notebookModeRef = useRef(false);
  notebookModeRef.current = notebookMode;
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showCcMenu, setShowCcMenu] = useState(false);
  const [ccEnabled, setCcEnabled] = useState<boolean>(() => Boolean(video?.subtitleTracks?.length));
  const userForcedCcOffRef = useRef(false);
  const prevSubTrackCountRef = useRef<number>(video?.subtitleTracks?.length ?? 0);
  const prevSubVideoIdRef = useRef<string | undefined>(video?.id);
  const [soundCuesEnabled, setSoundCuesEnabled] = useState(true);
  const [liveSoundCue, setLiveSoundCue] = useState<string | null>(null);
  const [liveSpeechActive, setLiveSpeechActive] = useState(false);
  const [liveSpeechText, setLiveSpeechText] = useState<string | null>(null);
  const [liveSpeechError, setLiveSpeechError] = useState<string | null>(null);
  const [speechLang, setSpeechLang] = useState<'en-IN' | 'hi-IN' | 'gu-IN' | 'en-US'>('en-IN');
  const [lookupLang, setLookupLang] = useState<LookupLang>('en');
  const [quickLookupInput, setQuickLookupInput] = useState('');
  const [externalLookupTerm, setExternalLookupTerm] = useState<string | null>(null);
  const [embeddedCueText, setEmbeddedCueText] = useState<string | null>(null);
  const ccPopoverRef = useRef<HTMLDivElement | null>(null);
  const subtitleFileInputRef = useRef<HTMLInputElement | null>(null);
  const bulkSubtitleFilesInputRef = useRef<HTMLInputElement | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const wasPlayingBeforeLookupRef = useRef(false);
  const [theaterAnimActive, setTheaterAnimActive] = useState(false);
  const [pipAnimActive, setPipAnimActive] = useState(false);
  const [showStatsHud, setShowStatsHud] = useState(false);
  const [osdText, setOsdText] = useState<string | null>(null);
  // Fullscreen Left Studio Tools drawer (mirrors Right Editing Rail!)
  const [leftStudioOpen, setLeftStudioOpen] = useState(false);
  const [leftStudioTab, setLeftStudioTab] = useState<InspectorTab>('bookmarks');
  // Instant 'B' Quick Bookmark Note Box overlay
  const [quickNoteOverlay, setQuickNoteOverlay] = useState<{
    timestamp: number;
    thumbnail?: string;
    note: string;
  } | null>(null);
  const quickNoteTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [celebrationTitle, setCelebrationTitle] = useState<string | null>(null);
  const celebrationTimerRef = useRef<number | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const triggerFullVideoCelebration = useCallback((title: string) => {
    setCelebrationTitle(title);
    if (celebrationTimerRef.current) window.clearTimeout(celebrationTimerRef.current);
    celebrationTimerRef.current = window.setTimeout(() => {
      setCelebrationTitle(null);
      celebrationTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (celebrationTimerRef.current) window.clearTimeout(celebrationTimerRef.current);
      if (autoAdvanceTimerRef.current) window.clearTimeout(autoAdvanceTimerRef.current);
    };
  }, []);
  const [adaptiveState, setAdaptiveState] = useState<{
    active: boolean;
    rate: number;
    zone: AdaptivePaceZone;
    label: string;
  }>({ active: false, rate: 1, zone: 'normal', label: 'Steady · 1.4×' });
  const adaptiveTrackerRef = useRef<AdaptivePaceTracker>(new AdaptivePaceTracker());
  const activeCueRef = useRef<{ id: string; start: number; end: number; text: string } | null>(null);
  const nextCueRef = useRef<{ id: string; start: number; end: number; text: string } | null>(null);
  const [isHold2x, setIsHold2x] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ x: number; time: number; chapter?: string } | null>(null);
  const [statsSnap, setStatsSnap] = useState({ res: '-', dropped: 0, total: 0, fps: 30, rms: 0, bufPct: 0 });
  const [stamp, setStamp] = useState<{ id: number; label: string; side: 'center' | 'left' | 'right' } | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[] | null>(null);
  const [ytApiFallback, setYtApiFallback] = useState(false);
  // Default external direct URLs to corsBypass=true so non-CORS external MP4/WebM streams play immediately!
  const [corsBypass, setCorsBypass] = useState(() => video?.sourceType === 'url');
  const [hasStartedPlayback, setHasStartedPlayback] = useState(false);
  const [mediaErrorMsg, setMediaErrorMsg] = useState<string | null>(null);
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const introSkippedVideoRef = useRef<string | null>(null);
  const outroSkippedVideoRef = useRef<string | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const speedPopoverRef = useRef<HTMLDivElement | null>(null);
  const clipRecorderRef = useRef<MediaRecorder | null>(null);
  const clipIntervalRef = useRef<number | null>(null);

  // Refs for fresh callbacks/settings inside YouTube API polling interval
  const latestSettingsRef = useRef(settings);
  latestSettingsRef.current = settings;
  const latestOnProgressRef = useRef(onVideoProgress);
  latestOnProgressRef.current = onVideoProgress;
  const latestOnEndedRef = useRef(onVideoEnded);
  latestOnEndedRef.current = onVideoEnded;
  const latestOnTimeExtRef = useRef(onTimeUpdateExternal);
  latestOnTimeExtRef.current = onTimeUpdateExternal;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const silenceSkipRef = useRef(settings.audioEq.silenceSkip);
  silenceSkipRef.current = settings.audioEq.silenceSkip;
  const isRecordingClipRef = useRef(isRecordingClip);
  isRecordingClipRef.current = isRecordingClip;
  const pauseSpaceActivatedRef = useRef(false);
  const dismissedPopoverAtRef = useRef(0);

  const triggerStamp = useCallback((label: string, side: 'center' | 'left' | 'right' = 'center') => {
    setStamp({ id: Date.now(), label, side });
  }, []);

  const osdTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const lastWatchTickRef = useRef<number>(Date.now());
  const musicHoldCountRef = useRef<number>(0);
  const spaceHoldTimerRef = useRef<number | null>(null);
  const spaceHeldActiveRef = useRef<boolean>(false);
  const pauseSpaceHoldRef = useRef<number | null>(null);

  const triggerOsd = useCallback((text: string) => {
    setOsdText(text);
    if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => setOsdText(null), 1300);
  }, []);

  const bumpControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (isPlayingRef.current && !showSpeedMenu && !showCcMenu && !quickNoteOverlay) {
        setControlsVisible(false);
      }
    }, 2400);
  }, [showSpeedMenu, showCcMenu, quickNoteOverlay]);

  useEffect(() => {
    if (isPlaying) {
      bumpControls();
    } else {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      setControlsVisible(true);
    }
  }, [isPlaying, isFullscreen, bumpControls]);

  // Close fullscreen Left Studio Tools panel automatically when playing or leaving fullscreen
  useEffect(() => {
    if (!isFullscreen || isPlaying) {
      setLeftStudioOpen(false);
    }
  }, [isFullscreen, isPlaying]);

  // Decode visual audio waveform peaks asynchronously for short local/demo videos (guarded against multi-hour OOM + abortable on track switch)
  useEffect(() => {
    const controller = new AbortController();
    setWaveformPeaks(null);
    if (!video || video.sourceType === 'youtube' || video.isEphemeral || corsBypass) return;
    extractAudioWaveformPeaks(video.id, video.src, {
      durationSec: video.duration,
      signal: controller.signal,
    }).then((peaks) => {
      if (!controller.signal.aborted && peaks) setWaveformPeaks(peaks);
    });
    return () => {
      controller.abort();
    };
  }, [video?.id, video?.src, video?.sourceType, video?.isEphemeral, video?.duration, corsBypass]);

  // Mount real YouTube IFrame Player API when playing YouTube sources (falls back cleanly if offline)
  useEffect(() => {
    ytReadyRef.current = false;
    if (!video || video.sourceType !== 'youtube' || !video.youtubeId) {
      ytPlayerRef.current?.destroy();
      ytPlayerRef.current = null;
      setYtApiFallback(false);
      return;
    }
    let disposed = false;
    let pollId: number | null = null;
    setYtApiFallback(false);

    loadYouTubeIframeApi().then((YT) => {
      if (disposed) return;
      if (!YT || !ytHostRef.current) {
        setYtApiFallback(true);
        return;
      }
      ytHostRef.current.innerHTML = '';
      const mountDiv = document.createElement('div');
      ytHostRef.current.appendChild(mountDiv);

      const ytPlayer = new YT.Player(mountDiv, {
        width: '100%',
        height: '100%',
        videoId: video.youtubeId!,
        playerVars: {
          controls: 0,
          rel: 0,
          modestbranding: 1,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          playsinline: 1,
          enablejsapi: 1,
          cc_load_policy: 0,
          origin: typeof window !== 'undefined' ? window.location.origin : '',
          start: video.lastPosition > 2 ? Math.floor(video.lastPosition) : 0,
        },
        events: {
          onReady: (ev) => {
            if (disposed) return;
            ytPlayerRef.current = ev.target;
            ytReadyRef.current = true;
            const iframe = ev.target.getIframe?.();
            if (iframe) {
              iframe.style.width = '100%';
              iframe.style.height = '100%';
              iframe.style.position = 'absolute';
              iframe.style.inset = '0';
              iframe.style.border = '0';
            }
            const realTitle = ev.target.getVideoData?.()?.title?.trim();
            if (realTitle && /^YouTube Video\s*\(/i.test(video.title)) {
              onUpdateVideoTitle?.(video.id, realTitle);
            }
            const dur = ev.target.getDuration();
            if (dur > 0) setDuration(dur);
            const ytRate = snapYouTubePlaybackRate(
              desiredRateRef.current,
              ev.target.getAvailablePlaybackRates?.()
            );
            ev.target.setPlaybackRate(ytRate);
            ev.target.setVolume(Math.round(latestSettingsRef.current.volume * 100));
            if (latestSettingsRef.current.muted) ev.target.mute();
            else ev.target.unMute();
            if (pendingSeekRef && pendingSeekRef.current !== null) {
              ev.target.seekTo(pendingSeekRef.current, true);
              pendingSeekRef.current = null;
            }
            let tickCount = 0;
            pollId = window.setInterval(() => {
              if (!ytPlayerRef.current || !ytReadyRef.current) return;
              tickCount += 1;
              const t = ytPlayerRef.current.getCurrentTime() || 0;
              const d = ytPlayerRef.current.getDuration() || video.duration || 0;
              const playing = ytPlayerRef.current.getPlayerState() === YT.PlayerState.PLAYING;
              const loadedFrac = ytPlayerRef.current.getVideoLoadedFraction?.() ?? 0;
              // Guard against YouTube silently resetting playbackRate back to 1x after start/seek/quality switch
              if (playing && !spaceHeldActiveRef.current && !latestSettingsRef.current.audioEq.silenceSkip) {
                try {
                  const wantYt = snapYouTubePlaybackRate(
                    desiredRateRef.current,
                    ytPlayerRef.current.getAvailablePlaybackRates?.()
                  );
                  const actualYt = ytPlayerRef.current.getPlaybackRate?.();
                  if (typeof actualYt === 'number' && Math.abs(actualYt - wantYt) > 0.01) {
                    ytPlayerRef.current.setPlaybackRate(wantYt);
                  }
                } catch {
                  // ignore transient iframe errors
                }
              }
              setCurrentTime(t);
              if (d > 0) {
                setDuration(d);
                setBufferedEnd(d * loadedFrac);
              }
              setIsPlaying(playing);
              latestOnTimeExtRef.current(t, d, playing);
              if (playing && tickCount % 4 === 0) {
                latestOnProgressRef.current(video.id, t, d, 1, desiredRateRef.current);
              }
            }, 250);
          },
          onPlaybackRateChange: (ev) => {
            if (spaceHeldActiveRef.current || silenceSkipRef.current) return;
            try {
              const wantYt = snapYouTubePlaybackRate(
                desiredRateRef.current,
                ev.target.getAvailablePlaybackRates?.()
              );
              if (typeof ev.data === 'number' && Math.abs(ev.data - wantYt) > 0.01) {
                ev.target.setPlaybackRate(wantYt);
              }
            } catch {
              // ignore
            }
          },
          onStateChange: (ev) => {
            if (ev.data === YT.PlayerState.PLAYING || ev.data === YT.PlayerState.BUFFERING) {
              // Re-apply snapped playback rate when YouTube transitions to BUFFERING / PLAYING (YT ignores rate while CUED)
              try {
                const desired = spaceHeldActiveRef.current
                  ? 2.0
                  : latestSettingsRef.current.audioEq.silenceSkip
                  ? adaptiveTrackerRef.current.update(Date.now(), null, activeCueRef.current).targetRate
                  : desiredRateRef.current;
                ev.target.setPlaybackRate(
                  snapYouTubePlaybackRate(desired, ev.target.getAvailablePlaybackRates?.())
                );
              } catch {
                // ignore
              }
              if (ev.data === YT.PlayerState.PLAYING) {
                setIsPlaying(true);
                setHasStartedPlayback(true);
                setMediaErrorMsg(null);
              }
            } else if (ev.data === YT.PlayerState.PAUSED) {
              setIsPlaying(false);
              setHasStartedPlayback(true);
            } else if (ev.data === YT.PlayerState.ENDED) {
              setIsPlaying(false);
              triggerFullVideoCelebration(video.title);
              if (autoAdvanceTimerRef.current) window.clearTimeout(autoAdvanceTimerRef.current);
              autoAdvanceTimerRef.current = window.setTimeout(() => {
                autoAdvanceTimerRef.current = null;
                latestOnEndedRef.current();
              }, 1900);
            }
          },
          onError: (ev) => {
            if (ev.data === 101 || ev.data === 150) {
              setMediaErrorMsg('The video owner disabled playback inside external players. Try another YouTube video or local file.');
            } else if (ev.data === 100) {
              setMediaErrorMsg('This YouTube video was removed or marked private.');
            }
          },
        },
      });
      ytPlayerRef.current = ytPlayer;
    });

    return () => {
      disposed = true;
      ytReadyRef.current = false;
      if (pollId) window.clearInterval(pollId);
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
    };
  }, [video?.id, video?.youtubeId, video?.sourceType]);

  // Capture video frame as dataURL
  const captureFrameDataUrl = useCallback(
    (maxWidth = 420): string | undefined => {
      const el = videoRef.current;
      if (!el || el.videoWidth === 0 || el.videoHeight === 0) return undefined;
      try {
        const scale = Math.min(1, maxWidth / el.videoWidth);
        const w = Math.round(el.videoWidth * scale);
        const h = Math.round(el.videoHeight * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return undefined;
        ctx.drawImage(el, 0, 0, w, h);

        // Use compressed JPEG for stored thumbnails (PDF-ready!) and PNG for full-res HD downloads
        if (maxWidth <= 640) {
          return canvas.toDataURL('image/jpeg', 0.84);
        }
        return canvas.toDataURL('image/png');
      } catch {
        return undefined;
      }
    },
    []
  );

  const takeScreenshot = useCallback(
    () => {
      const safeTitle = (video?.title ?? 'snapshot').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 40);
      const tsStr = formatTime(ytPlayerRef.current?.getCurrentTime() ?? videoRef.current?.currentTime ?? currentTime);

      // Local / HTML5 video frame capture
      const el = videoRef.current;
      if (el && el.videoWidth > 0 && video?.sourceType !== 'youtube') {
        const dataUrl = captureFrameDataUrl(el.videoWidth || 1280);
        if (dataUrl) {
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = `${safeTitle}_${tsStr.replace(/:/g, '-')}.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          triggerOsd(`HD Snapshot saved @ ${tsStr}`);
          return;
        }
      }

      // YouTube or CORS-restricted stream fallback: draw CORS-enabled poster + timestamp cleanly
      if (video?.sourceType === 'youtube' && video.youtubeId) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = `https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`;
        img.onload = () => {
          try {
            const c = document.createElement('canvas');
            c.width = img.naturalWidth || 1280;
            c.height = img.naturalHeight || 720;
            const ctx = c.getContext('2d');
            if (!ctx) return;
            ctx.drawImage(img, 0, 0, c.width, c.height);
            ctx.fillStyle = 'rgba(10,12,18,0.78)';
            ctx.fillRect(14, 14, 210, 28);
            ctx.fillStyle = '#ffe033';
            ctx.font = 'bold 14px sans-serif';
            ctx.fillText(`SNAPSHOT @ ${tsStr}`, 22, 33);
            const url = c.toDataURL('image/png');
            const a = document.createElement('a');
            a.href = url;
            a.download = `${safeTitle}_${tsStr.replace(/:/g, '-')}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            triggerOsd(`Snapshot saved @ ${tsStr}`);
          } catch {
            triggerOsd('Could not export snapshot');
          }
        };
        img.onerror = () => triggerOsd('Could not load YouTube thumbnail for snapshot');
        return;
      }

      triggerOsd('Play or load a video frame first to take a snapshot');
    },
    [captureFrameDataUrl, currentTime, triggerOsd, video]
  );

  // Helper to apply playback rate reliably (sets desiredRateRef + defaultPlaybackRate + preservesPitch + YouTube rate snap/fallback)
  const applyPlaybackRate = useCallback((rate: number, isAdaptiveOverride = false) => {
    const clamped = Math.max(0.25, Math.min(4, Math.round(rate * 20) / 20));
    if (isAdaptiveOverride) {
      adaptiveRateRef.current = clamped;
    } else {
      desiredRateRef.current = clamped;
    }
    const el = videoRef.current;
    if (el) {
      el.defaultPlaybackRate = clamped;
      el.playbackRate = clamped;
      const pitched = el as HTMLVideoElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
        mozPreservesPitch?: boolean;
      };
      if ('preservesPitch' in pitched) pitched.preservesPitch = true;
      if ('webkitPreservesPitch' in pitched) pitched.webkitPreservesPitch = true;
      if ('mozPreservesPitch' in pitched) pitched.mozPreservesPitch = true;
      // Next-frame invariant guard so browser media pipeline never reverts the rate on play/seek transitions
      window.requestAnimationFrame(() => {
        const curEl = videoRef.current;
        if (!curEl || spaceHeldActiveRef.current || isRecordingClipRef.current) return;
        const expected = silenceSkipRef.current ? adaptiveRateRef.current : desiredRateRef.current;
        if (Math.abs(curEl.playbackRate - expected) > 0.02) {
          curEl.defaultPlaybackRate = expected;
          curEl.playbackRate = expected;
        }
      });
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        const ytRate = snapYouTubePlaybackRate(clamped, ytPlayerRef.current.getAvailablePlaybackRates?.());
        ytPlayerRef.current.setPlaybackRate(ytRate);
        // Delayed YouTube verification retry in case iframe was transitioning out of CUED/BUFFERING
        window.setTimeout(() => {
          const yt = ytPlayerRef.current;
          if (!yt || !ytReadyRef.current || spaceHeldActiveRef.current) return;
          const want = snapYouTubePlaybackRate(
            silenceSkipRef.current ? adaptiveRateRef.current : desiredRateRef.current,
            yt.getAvailablePlaybackRates?.()
          );
          try {
            const actual = yt.getPlaybackRate?.();
            if (typeof actual === 'number' && Math.abs(actual - want) > 0.01) {
              yt.setPlaybackRate(want);
            }
          } catch {
            // ignore
          }
        }, 180);
      } catch {
        // ignore if YT iframe not ready yet
      }
    } else if (ytFallbackIframeRef.current?.contentWindow) {
      try {
        const ytRate = snapYouTubePlaybackRate(clamped);
        ytFallbackIframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [ytRate] }),
          '*'
        );
      } catch {
        // ignore
      }
    }
  }, []);

  // Unified Smart Adaptive toggle (used by Settings Popover + Studio FX Sidebar so Web Audio ALWAYS unlocks in user gesture!)
  const handleToggleSmartAdaptive = useCallback(
    (next: boolean) => {
      silenceSkipRef.current = next;
      const startRate = next ? 1.4 : desiredRateRef.current;
      adaptiveTrackerRef.current.reset(startRate);
      adaptiveRateRef.current = startRate;

      if (next) {
        if (videoRef.current && video?.sourceType !== 'youtube' && !corsBypass) {
          const engine = getAudioEngine();
          engine.attach(videoRef.current);
          engine.applySettings({ ...latestSettingsRef.current.audioEq, enabled: true, silenceSkip: true });
          engine.resume();
        }
        applyPlaybackRate(startRate, true);
        setAdaptiveState({
          active: true,
          rate: startRate,
          zone: 'normal',
          label: `Steady · ${startRate.toFixed(1)}×`,
        });
      } else {
        setAdaptiveState((prev) => ({ ...prev, active: false, rate: desiredRateRef.current }));
        applyPlaybackRate(desiredRateRef.current, false);
      }

      onUpdateSettings((prev) => ({
        ...prev,
        audioEq: { ...prev.audioEq, enabled: true, silenceSkip: next },
      }));
      triggerOsd(
        next
          ? video?.sourceType === 'youtube' && !video?.subtitleTracks?.length
            ? 'Smart Adaptive ON (load .SRT/.VTT or local video for live speech pace)'
            : 'Smart Adaptive ON (1.0× dense ↔ 2.0× casual)'
          : `Smart Adaptive OFF (${desiredRateRef.current}×)`
      );
    },
    [video?.sourceType, video?.subtitleTracks?.length, corsBypass, getAudioEngine, applyPlaybackRate, onUpdateSettings, triggerOsd]
  );

  // Resume Web Audio automatically on the next user click/key if browser autoplay policy started AudioContext suspended
  useEffect(() => {
    const unlockAudio = () => {
      audioEngineRef.current?.resume();
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  // Compute exact rendered video frame box (object-fit: contain rect) so Pause Studio drawings stay 100% locked when sidebar opens!
  const syncVideoFrameRect = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const cw = vp.clientWidth;
    const ch = vp.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    const el = videoRef.current;
    const aspect =
      video?.sourceType !== 'youtube' && el && el.videoWidth > 0 && el.videoHeight > 0
        ? el.videoWidth / el.videoHeight
        : 16 / 9;
    let w = cw;
    let h = cw / aspect;
    if (h > ch) {
      h = ch;
      w = ch * aspect;
    }
    const left = (cw - w) / 2;
    const top = (ch - h) / 2;
    setVideoFrameRect((prev) =>
      prev &&
      Math.abs(prev.left - left) < 0.5 &&
      Math.abs(prev.top - top) < 0.5 &&
      Math.abs(prev.width - w) < 0.5 &&
      Math.abs(prev.height - h) < 0.5 &&
      Math.abs(prev.aspect - aspect) < 0.002
        ? prev
        : { left, top, width: w, height: h, aspect }
    );
  }, [video?.sourceType]);

  useEffect(() => {
    syncVideoFrameRect();
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncVideoFrameRect());
    ro.observe(vp);
    return () => ro.disconnect();
  }, [syncVideoFrameRect, isFullscreen, leftStudioOpen, video?.id]);

  // Synchronous <video> ref callback: applies speed/pitch/volume the exact microsecond <video> mounts (e.g. after folder unlock / rehydration!)
  const bindVideoRef = useCallback(
    (node: HTMLVideoElement | null) => {
      videoRef.current = node;
      if (!node) return;
      const targetRate = spaceHeldActiveRef.current
        ? 2.0
        : silenceSkipRef.current
        ? adaptiveRateRef.current
        : desiredRateRef.current;
      const clamped = Math.max(0.25, Math.min(4, targetRate || 1));
      node.defaultPlaybackRate = clamped;
      node.playbackRate = clamped;
      const pitched = node as HTMLVideoElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
        mozPreservesPitch?: boolean;
      };
      if ('preservesPitch' in pitched) pitched.preservesPitch = true;
      if ('webkitPreservesPitch' in pitched) pitched.webkitPreservesPitch = true;
      if ('mozPreservesPitch' in pitched) pitched.mozPreservesPitch = true;
      node.volume = latestSettingsRef.current.volume;
      node.muted = latestSettingsRef.current.muted;
    },
    []
  );

  // Sync audio engine & playback settings whenever they change (HTML5 + YouTube + folder rehydration!)
  useEffect(() => {
    const el = videoRef.current;
    if (el) {
      el.volume = settings.volume;
      el.muted = settings.muted;
      if (!settings.audioEq.silenceSkip && !spaceHeldActiveRef.current) {
        applyPlaybackRate(settings.playbackRate);
      }
      // Only attach Web Audio DSP engine when an audio DSP feature is actually enabled
      // (avoids needlessly detaching Chrome's native hardware playback-rate/pitch pipeline!)
      const needsAudioEngine =
        settings.audioEq.silenceSkip ||
        settings.audioEq.volumeBoost !== 100 ||
        settings.audioEq.mono ||
        settings.audioEq.bands.some((b) => b !== 0);
      if (!corsBypass && needsAudioEngine) {
        const engine = getAudioEngine();
        engine.attach(el);
        engine.applySettings(settings.audioEq);
        if (!el.paused) engine.resume();
      } else {
        audioEngineRef.current?.applySettings(settings.audioEq);
      }
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        if (!settings.audioEq.silenceSkip && !spaceHeldActiveRef.current) {
          desiredRateRef.current = settings.playbackRate;
          const ytRate = snapYouTubePlaybackRate(
            settings.playbackRate,
            ytPlayerRef.current.getAvailablePlaybackRates?.()
          );
          ytPlayerRef.current.setPlaybackRate(ytRate);
        }
        ytPlayerRef.current.setVolume(Math.round(settings.volume * 100));
        if (settings.muted) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      } catch {
        // ignore if YT iframe not ready yet
      }
    } else if (ytFallbackIframeRef.current?.contentWindow && video?.sourceType === 'youtube') {
      try {
        if (!settings.audioEq.silenceSkip && !spaceHeldActiveRef.current) {
          desiredRateRef.current = settings.playbackRate;
          const ytRate = snapYouTubePlaybackRate(settings.playbackRate);
          ytFallbackIframeRef.current.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [ytRate] }),
            '*'
          );
        }
      } catch {
        // ignore
      }
    }
  }, [
    video?.id,
    video?.src,
    video?.isEphemeral,
    video?.sourceType,
    settings.volume,
    settings.muted,
    settings.playbackRate,
    settings.audioEq,
    ccEnabled,
    soundCuesEnabled,
    isHold2x,
    corsBypass,
    getAudioEngine,
    applyPlaybackRate,
  ]);

  // Reset & resume on video change (+ clean up any running clip recorder)
  useEffect(() => {
    if (clipIntervalRef.current) {
      window.clearInterval(clipIntervalRef.current);
      clipIntervalRef.current = null;
    }
    if (clipRecorderRef.current && clipRecorderRef.current.state !== 'inactive') {
      try {
        clipRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setIsRecordingClip(false);
    setCorsBypass(video?.sourceType === 'url');
    setHasStartedPlayback(false);
    setMediaErrorMsg(null);
    setQuickNoteOverlay(null);
    setLeftStudioOpen(false);
    const el = videoRef.current;
    setIsPlaying(false);
    adaptiveTrackerRef.current.reset(settings.audioEq.silenceSkip ? 1.4 : settings.playbackRate);
    audioEngineRef.current?.resetGainCalibration();
    desiredRateRef.current = settings.playbackRate;
    adaptiveRateRef.current = settings.audioEq.silenceSkip ? 1.4 : settings.playbackRate;
    setAdaptiveState({
      active: settings.audioEq.silenceSkip,
      rate: settings.audioEq.silenceSkip ? 1.4 : settings.playbackRate,
      zone: 'normal',
      label: 'Steady · 1.4×',
    });
    setLiveSoundCue(null);
    setEmbeddedCueText(null);
    if (video?.subtitleTracks?.length) {
      setCcEnabled(true);
    }
    introSkippedVideoRef.current = null;
    outroSkippedVideoRef.current = null;
    setCurrentTime(video?.lastPosition ?? 0);
    setDuration(video?.duration ?? 0);
    setBufferedEnd(0);
    if (el && video && video.sourceType !== 'youtube' && !video.isEphemeral) {
      el.defaultPlaybackRate = settings.playbackRate;
      el.load();
    }
    if (video) {
      updateMediaSessionMetadata(video.title, playlistName, video.folder || 'Smart Video Player Pro');
    }
  }, [video?.id, video?.src, playlistName]);

  useEffect(() => {
    return () => {
      if (clipIntervalRef.current) window.clearInterval(clipIntervalRef.current);
      if (clipRecorderRef.current && clipRecorderRef.current.state !== 'inactive') {
        try {
          clipRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Fullscreen listener (native OS fullscreen; Escape exit for viewport fallback is handled in the unified keyboard state machine below so Pause Studio / modals take priority)
  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsNativeFullscreen(active);
      if (!active) {
        setIsPseudoFullscreen(false);
        setNotebookMode(false);
        setNotebookPipOpen(true);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Compute active subtitle cue from attached .srt/.vtt tracks
  const activeSubtitleTrack = useMemo(() => {
    if (!video || video.subtitleTracks.length === 0) return null;
    return (
      video.subtitleTracks.find((t) => t.id === video.activeSubtitleId) ??
      video.subtitleTracks[0]
    );
  }, [video]);

  const activeCue = useMemo(() => {
    if (!activeSubtitleTrack) return null;
    return findActiveCue(activeSubtitleTrack.cues, currentTime, settings.subtitleStyle.timeOffset);
  }, [activeSubtitleTrack, currentTime, settings.subtitleStyle.timeOffset]);
  activeCueRef.current = activeCue;

  const nextCue = useMemo(() => {
    if (!activeSubtitleTrack) return null;
    return findNextCue(activeSubtitleTrack.cues, currentTime, settings.subtitleStyle.timeOffset);
  }, [activeSubtitleTrack, currentTime, settings.subtitleStyle.timeOffset]);
  nextCueRef.current = nextCue;

  // Auto-enable Closed Captions when active video newly receives bulk/single .SRT/.VTT tracks
  // or when switching to a captioned lecture (unless the user explicitly turned CC off)
  useEffect(() => {
    const count = video?.subtitleTracks?.length ?? 0;
    const vidChanged = prevSubVideoIdRef.current !== video?.id;
    const newlyAttached = !vidChanged && prevSubTrackCountRef.current === 0 && count > 0;
    prevSubVideoIdRef.current = video?.id;
    prevSubTrackCountRef.current = count;

    if (newlyAttached) {
      userForcedCcOffRef.current = false;
      setCcEnabled(true);
    } else if (vidChanged && count > 0 && !userForcedCcOffRef.current) {
      setCcEnabled(true);
    }
  }, [video?.id, video?.subtitleTracks?.length]);

  // Embedded HTML5 <track> captions support
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !ccEnabled) {
      setEmbeddedCueText(null);
      return;
    }
    const tracks = el.textTracks;
    if (!tracks || tracks.length === 0) return;
    const track = tracks[0];
    track.mode = 'hidden';
    const onCueChange = () => {
      const cues = track.activeCues;
      if (cues && cues.length > 0) {
        const texts = Array.from(cues)
          .map((c) => (c as VTTCue).text || '')
          .filter(Boolean);
        setEmbeddedCueText(texts.join('\n') || null);
      } else {
        setEmbeddedCueText(null);
      }
    };
    track.addEventListener('cuechange', onCueChange);
    onCueChange();
    return () => track.removeEventListener('cuechange', onCueChange);
  }, [ccEnabled, video?.id]);

  // Sync YouTube built-in CC module when user toggles CC on YouTube videos
  useEffect(() => {
    if (video?.sourceType !== 'youtube' || !ytPlayerRef.current) return;
    try {
      if (ccEnabled) {
        ytPlayerRef.current.loadModule?.('captions');
        ytPlayerRef.current.setOption?.('captions', 'reload', true);
      } else {
        ytPlayerRef.current.unloadModule?.('captions');
      }
    } catch {
      // ignore if YouTube iframe doesn't expose captions module
    }
  }, [ccEnabled, video?.sourceType, video?.id]);

  // Optional browser live speech-to-text CC (same-language spoken captions when no .srt is attached)
  const speechRecognitionCtor = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
  }, []);

  useEffect(() => {
    if (!ccEnabled || !liveSpeechActive || !speechRecognitionCtor) {
      speechRecRef.current?.stop();
      speechRecRef.current = null;
      if (!liveSpeechActive) setLiveSpeechText(null);
      return;
    }
    let stopped = false;
    const rec = new speechRecognitionCtor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = speechLang;
    rec.onresult = (ev) => {
      const idx = ev.results.length - 1;
      const transcript = ev.results[idx]?.[0]?.transcript?.trim();
      if (transcript) setLiveSpeechText(transcript);
    };
    rec.onerror = () => {
      if (!stopped) {
        setLiveSpeechActive(false);
        setLiveSpeechError('Live Speech CC needs microphone access (or use Load .SRT / .VTT).');
      }
    };
    rec.onend = () => {
      if (!stopped) {
        try {
          rec.start();
        } catch {
          setLiveSpeechActive(false);
        }
      }
    };
    try {
      setLiveSpeechError(null);
      rec.start();
      speechRecRef.current = rec;
    } catch {
      setLiveSpeechActive(false);
      setLiveSpeechError('Could not start Live Speech recognition in this browser.');
    }
    return () => {
      stopped = true;
      try {
        rec.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    };
  }, [ccEnabled, liveSpeechActive, speechLang, speechRecognitionCtor]);

  // Ambient glow (4-quadrant vivid glow on Local + YouTube!) + Smart Adaptive Speech Pace + Live Sound Cues + Stats HUD
  useEffect(() => {
    if (!video) return;
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 8;
    sampleCanvas.height = 6;
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

    const boostRgb = (r: number, g: number, b: number): [number, number, number] => {
      const avg = (r + g + b) / 3;
      const sat = 1.65;
      const lift = avg < 55 ? 45 : 14;
      return [
        Math.max(0, Math.min(255, Math.round(avg + (r - avg) * sat + lift))),
        Math.max(0, Math.min(255, Math.round(avg + (g - avg) * sat + lift))),
        Math.max(0, Math.min(255, Math.round(avg + (b - avg) * sat + lift))),
      ];
    };

    const paintAmbientFromCanvas = () => {
      if (!sampleCtx || !glowRef.current) return;
      const data = sampleCtx.getImageData(0, 0, 8, 6).data;
      const sampleQuad = (x0: number, x1: number, y0: number, y1: number) => {
        let r = 0,
          g = 0,
          b = 0,
          n = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const idx = (y * 8 + x) * 4;
            r += data[idx];
            g += data[idx + 1];
            b += data[idx + 2];
            n++;
          }
        }
        return boostRgb(r / Math.max(1, n), g / Math.max(1, n), b / Math.max(1, n));
      };
      const [r1, g1, b1] = sampleQuad(0, 4, 0, 3);
      const [r2, g2, b2] = sampleQuad(4, 8, 0, 3);
      const [r3, g3, b3] = sampleQuad(0, 4, 3, 6);
      const [r4, g4, b4] = sampleQuad(4, 8, 3, 6);
      glowRef.current.style.background = [
        `radial-gradient(circle at 18% 22%, rgba(${r1},${g1},${b1},0.88), transparent 58%)`,
        `radial-gradient(circle at 82% 22%, rgba(${r2},${g2},${b2},0.85), transparent 58%)`,
        `radial-gradient(circle at 22% 80%, rgba(${r3},${g3},${b3},0.82), transparent 60%)`,
        `radial-gradient(circle at 80% 80%, rgba(${r4},${g4},${b4},0.82), transparent 60%)`,
      ].join(', ');
    };

    // For YouTube videos, paint a rich ambient glow from the CORS-enabled thumbnail
    if (video.sourceType === 'youtube' && settings.ambientGlow && video.youtubeId && sampleCtx) {
      const thumbImg = new Image();
      thumbImg.crossOrigin = 'anonymous';
      thumbImg.src = `https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`;
      thumbImg.onload = () => {
        try {
          sampleCtx.drawImage(thumbImg, 0, 0, 8, 6);
          paintAmbientFromCanvas();
        } catch {
          // ignore
        }
      };
    }

    let ambientSubTick = 0;
    const videoSourceType = video.sourceType;
    const videoDurationFallback = video.duration || 0;
    const tick = () => {
      const now = Date.now();
      const abActive = abRange.a !== null && abRange.b !== null && abRange.b > abRange.a;
      const adaptiveOn = silenceSkipRef.current;

      if (videoSourceType === 'youtube') {
        const yt = ytPlayerRef.current;
        const ytPlaying = yt?.getPlayerState?.() === 1;
        if (yt && ytPlaying && !spaceHeldActiveRef.current && !abActive && adaptiveOn) {
          const ytTime = yt.getCurrentTime?.() ?? 0;
          const snap = adaptiveTrackerRef.current.update(now, null, activeCueRef.current, {
            playbackRate: yt.getPlaybackRate?.() || 1,
            nextCue: nextCueRef.current,
            currentVideoTime: ytTime - latestSettingsRef.current.subtitleStyle.timeOffset,
          });
          const ytRate = snapYouTubePlaybackRate(snap.targetRate, yt.getAvailablePlaybackRates?.());
          adaptiveRateRef.current = ytRate;
          try {
            if (yt.getPlaybackRate?.() !== ytRate) yt.setPlaybackRate(ytRate);
          } catch {
            // ignore
          }
          const ytLabel =
            snap.zone === 'dense'
              ? `Dense / Fast · ${ytRate.toFixed(1)}×`
              : snap.zone === 'normal'
                ? `Steady · ${ytRate.toFixed(1)}×`
                : `Casual · ${ytRate.toFixed(1)}×`;
          setAdaptiveState((prev) =>
            prev.active && prev.rate === ytRate && prev.zone === snap.zone && prev.label === ytLabel
              ? prev
              : { active: true, rate: ytRate, zone: snap.zone, label: ytLabel }
          );
        } else if (!adaptiveOn) {
          setAdaptiveState((prev) => (prev.active ? { ...prev, active: false } : prev));
        }

        if (showStatsHud) {
          const loadedFrac = yt?.getVideoLoadedFraction?.() ?? 0;
          setStatsSnap({
            res: 'YouTube HD',
            dropped: 0,
            total: 0,
            fps: 30,
            rms: 0,
            bufPct: Math.round(loadedFrac * 100),
          });
        }
        return;
      }

      const el = videoRef.current;
      if (!el) return;

      // Ambient Glow — vivid 4-quadrant DOM ref mutation (throttled when Smart Adaptive runs at 95ms!)
      if (
        settings.ambientGlow &&
        glowRef.current &&
        sampleCtx &&
        el.videoWidth > 0 &&
        !corsBypass &&
        (!adaptiveOn || ambientSubTick % 3 === 0)
      ) {
        try {
          sampleCtx.drawImage(el, 0, 0, 8, 6);
          paintAmbientFromCanvas();
        } catch {
          // Cross-origin frame
        }
      }
      ambientSubTick += 1;

      // Compute real-time speech metrics ONLY when Smart Adaptive is active (or CC live music detection without .SRT)
      let metrics: {
        rms: number;
        speechEnergy: number;
        spectralFlux: number;
        voicePresence: number;
        isTransientClick: boolean;
        isMusicLike: boolean;
      } | null = null;
      if (
        !el.paused &&
        !corsBypass &&
        (adaptiveOn || (ccEnabled && soundCuesEnabled && !activeCueRef.current))
      ) {
        const engine = getAudioEngine();
        if (engine.attach(el)) {
          engine.resume();
          if (engine.isRunning()) {
            metrics = engine.getSpeechMetrics();
          }
        }
      }

      // Live audio sound cue detector for Closed Captions (e.g. [music])
      if (ccEnabled && soundCuesEnabled && !el.paused && metrics) {
        if (metrics.isMusicLike) {
          musicHoldCountRef.current += 1;
          if (musicHoldCountRef.current >= 3) {
            setLiveSoundCue((prev) => (prev === '[music]' ? prev : '[music]'));
          }
        } else {
          musicHoldCountRef.current = 0;
          setLiveSoundCue((prev) => (prev !== null ? null : prev));
        }
      } else {
        musicHoldCountRef.current = 0;
        setLiveSoundCue((prev) => (prev !== null ? null : prev));
      }

      // Smart Adaptive Pace Engine (Adjust to speech pace: 1.0x fast/dense <-> 2.0x casual/relaxed, never overwrites desiredRateRef!)
      if (
        !el.paused &&
        !spaceHeldActiveRef.current &&
        !abActive &&
        !isRecordingClipRef.current &&
        adaptiveOn
      ) {
        const snap = adaptiveTrackerRef.current.update(now, metrics, activeCueRef.current, {
          playbackRate: el.playbackRate || 1,
          nextCue: nextCueRef.current,
          currentVideoTime: el.currentTime - latestSettingsRef.current.subtitleStyle.timeOffset,
        });
        adaptiveRateRef.current = snap.targetRate;
        if (Math.abs(el.playbackRate - snap.targetRate) >= 0.02) {
          el.defaultPlaybackRate = snap.targetRate;
          el.playbackRate = snap.targetRate;
          if ('preservesPitch' in el) {
            (el as HTMLVideoElement & { preservesPitch?: boolean }).preservesPitch = true;
          }
        }
        setAdaptiveState((prev) =>
          prev.active && prev.rate === snap.targetRate && prev.zone === snap.zone && prev.label === snap.label
            ? prev
            : { active: true, rate: snap.targetRate, zone: snap.zone, label: snap.label }
        );
      } else if (!adaptiveOn) {
        setAdaptiveState((prev) => {
          if (!prev.active) return prev;
          if (!spaceHeldActiveRef.current && !isRecordingClipRef.current) {
            el.defaultPlaybackRate = desiredRateRef.current;
            el.playbackRate = desiredRateRef.current;
          }
          return { ...prev, active: false };
        });
      }

      // Live Stats HUD
      if (showStatsHud) {
        const q = typeof el.getVideoPlaybackQuality === 'function' ? el.getVideoPlaybackQuality() : null;
        const dur = el.duration || videoDurationFallback || 0;
        const bufEnd = el.buffered.length > 0 ? el.buffered.end(el.buffered.length - 1) : 0;
        setStatsSnap({
          res: el.videoWidth ? `${el.videoWidth}×${el.videoHeight}` : '-',
          dropped: q?.droppedVideoFrames ?? 0,
          total: q?.totalVideoFrames ?? 0,
          fps: 30,
          rms: Number((metrics?.rms ?? audioEngineRef.current?.getRmsLevel() ?? 0).toFixed(4)),
          bufPct: dur > 0 ? Math.min(100, Math.round((bufEnd / dur) * 100)) : 0,
        });
      }
    };

    tick();
    // Sample at ~10.5 Hz (95ms) when Smart Adaptive is active so speech syllable rate exceeds Nyquist without CPU waste
    const interval = window.setInterval(tick, settings.audioEq.silenceSkip ? 95 : 260);

    return () => window.clearInterval(interval);
  }, [
    video?.id,
    video?.sourceType,
    video?.youtubeId,
    video?.duration,
    corsBypass,
    getAudioEngine,
    settings.ambientGlow,
    settings.audioEq.silenceSkip,
    ccEnabled,
    soundCuesEnabled,
    abRange.a,
    abRange.b,
    showStatsHud,
  ]);

  // Activates STRICTLY when paused inside Fullscreen mode (never in Default or Theater mode, and suppressed during Quick 'B' Note Box!)
  const wantPauseStudio = Boolean(
    !miniMode &&
      isFullscreen &&
      video &&
      !video.isEphemeral &&
      !isPlaying &&
      !quickNoteOverlay &&
      !mediaErrorMsg &&
      !notebookMode &&
      sleepBreakDurationMin === null
  );
  const [showPauseStudio, setShowPauseStudio] = useState(false);
  const pauseRevealTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (pauseRevealTimerRef.current) {
      window.clearTimeout(pauseRevealTimerRef.current);
      pauseRevealTimerRef.current = null;
    }
    if (!wantPauseStudio) {
      setShowPauseStudio(false);
      return;
    }
    pauseRevealTimerRef.current = window.setTimeout(() => {
      pauseRevealTimerRef.current = null;
      setShowPauseStudio(true);
    }, 60);
    return () => {
      if (pauseRevealTimerRef.current) {
        window.clearTimeout(pauseRevealTimerRef.current);
        pauseRevealTimerRef.current = null;
      }
    };
  }, [wantPauseStudio]);

  // Notify App (Fullscreen-only overlay never alters non-fullscreen sidebar)
  useEffect(() => {
    onPauseStudioChange?.(false);
  }, [onPauseStudioChange]);

  // Actual play trigger used both directly and after Save-as-PDF / Discard confirmation
  const resumeDirect = useCallback(() => {
    if (!video || video.isEphemeral) return;
    if (video.sourceType === 'youtube') {
      if (ytPlayerRef.current) {
        ytPlayerRef.current.playVideo();
        applyPlaybackRate(desiredRateRef.current);
      } else if (ytFallbackIframeRef.current?.contentWindow) {
        try {
          ytFallbackIframeRef.current.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
            '*'
          );
          applyPlaybackRate(desiredRateRef.current);
        } catch {
          // ignore
        }
      }
      setIsPlaying(true);
      setHasStartedPlayback(true);
      triggerStamp('▶ PLAY', 'center');
      bumpControls();
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    // Only attach Web Audio DSP when an audio feature (Smart Adaptive / Boost / Mono / EQ) is active!
    const needsAudioEngine =
      settings.audioEq.silenceSkip ||
      settings.audioEq.volumeBoost !== 100 ||
      settings.audioEq.mono ||
      settings.audioEq.bands.some((b) => b !== 0);
    if (!corsBypass && needsAudioEngine) {
      const engine = getAudioEngine();
      engine.attach(el);
      engine.applySettings(settings.audioEq);
      engine.resume();
    }
    // Enforce playback speed BOTH before and right after el.play() so speed NEVER resets to 1x!
    if (!silenceSkipRef.current && !spaceHeldActiveRef.current) {
      applyPlaybackRate(desiredRateRef.current);
    }
    el.play()
      .then(() => {
        if (!silenceSkipRef.current && !spaceHeldActiveRef.current) {
          applyPlaybackRate(desiredRateRef.current);
        }
      })
      .catch(() => {});
    setHasStartedPlayback(true);
    triggerStamp('▶ PLAY', 'center');
    bumpControls();
  }, [video, corsBypass, settings.audioEq, applyPlaybackRate, bumpControls, triggerStamp, getAudioEngine]);

  const activeVideoPdfQueueCount = useMemo(
    () => pdfQueue.filter((q) => q.videoId === video?.id).length,
    [pdfQueue, video?.id]
  );

  const activeVideoTotalNotes = useMemo(
    () => bookmarks.filter((b) => b.videoId === video?.id).length + activeVideoPdfQueueCount,
    [bookmarks, video?.id, activeVideoPdfQueueCount]
  );

  const pauseSession = usePauseStudySession({
    active: showPauseStudio,
    videoRef,
    videoTitle: video?.title ?? 'Lesson',
    playlistName,
    currentTime,
    corsBypass: corsBypass || video?.sourceType === 'youtube',
    youtubeId: video?.sourceType === 'youtube' ? video.youtubeId : undefined,
    queuedCount: activeVideoPdfQueueCount,
    onQueueCaptures: onQueuePdfCaptures,
    onExportCombinedPdf,
    onResumeConfirmed: resumeDirect,
    onNotify: triggerOsd,
  });

  // Open Quick 'B' Bookmark Note Box: immediately pauses video, captures frame, opens large text box!
  const openQuickBookmarkNote = useCallback(() => {
    if (!video || video.isEphemeral) return;
    const nowT = ytPlayerRef.current?.getCurrentTime() ?? videoRef.current?.currentTime ?? currentTime;
    // Pause video immediately
    if (video.sourceType === 'youtube') {
      ytPlayerRef.current?.pauseVideo();
      setIsPlaying(false);
    } else {
      videoRef.current?.pause();
    }
    const thumb =
      video.sourceType === 'youtube' && video.youtubeId
        ? `https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`
        : captureFrameDataUrl(480);
    setLeftStudioOpen(false);
    setQuickNoteOverlay({ timestamp: nowT, thumbnail: thumb, note: '' });
    // Delay focus past keyup so pressing 'B' never leaks the letter 'b' into the textarea
    window.setTimeout(() => quickNoteTextareaRef.current?.focus(), 65);
  }, [video, currentTime, captureFrameDataUrl]);

  // Save Quick 'B' Bookmark Note to Studio Tools -> Notes & immediately resume playback!
  const commitQuickBookmarkAndResume = useCallback(() => {
    if (!quickNoteOverlay || !video) return;
    const trimmed = quickNoteOverlay.note.trim();
    onSaveBookmarkNote({
      timestamp: quickNoteOverlay.timestamp,
      title: trimmed ? trimmed.slice(0, 64) : `Bookmark @ ${formatTime(quickNoteOverlay.timestamp)}`,
      note: trimmed,
      tag: 'concept',
      thumbnail: quickNoteOverlay.thumbnail,
    });
    setQuickNoteOverlay(null);
    triggerOsd(`Saved note @ ${formatTime(quickNoteOverlay.timestamp)} → Studio Tools`);
    resumeDirect();
  }, [quickNoteOverlay, video, onSaveBookmarkNote, triggerOsd, resumeDirect]);

  // Playback actions (gates resume on Pause Study Studio Save/Discard prompt when unsaved edits exist!)
  const togglePlay = useCallback(() => {
    if (!video || video.isEphemeral) return;
    if (video.sourceType === 'youtube') {
      if (ytPlayerRef.current) {
        const state = ytPlayerRef.current.getPlayerState();
        if (state === 1) {
          ytPlayerRef.current.pauseVideo();
          setIsPlaying(false);
          setHasStartedPlayback(true);
          triggerStamp('❚❚ PAUSE', 'center');
        } else {
          if (showPauseStudio && pauseSession.hasUnsavedWork()) {
            pauseSession.requestResume();
            return;
          }
          resumeDirect();
        }
      } else if (ytFallbackIframeRef.current?.contentWindow) {
        if (isPlayingRef.current) {
          try {
            ytFallbackIframeRef.current.contentWindow.postMessage(
              JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
              '*'
            );
          } catch {
            // ignore
          }
          setIsPlaying(false);
          setHasStartedPlayback(true);
          triggerStamp('❚❚ PAUSE', 'center');
        } else {
          if (showPauseStudio && pauseSession.hasUnsavedWork()) {
            pauseSession.requestResume();
            return;
          }
          resumeDirect();
        }
      }
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      if (showPauseStudio && pauseSession.hasUnsavedWork()) {
        pauseSession.requestResume();
        return;
      }
      resumeDirect();
    } else {
      el.pause();
      setHasStartedPlayback(true);
      triggerStamp('❚❚ PAUSE', 'center');
      bumpControls();
    }
  }, [video, showPauseStudio, pauseSession, resumeDirect, bumpControls, triggerStamp]);

  const seekTo = useCallback(
    (target: number) => {
      if (video?.sourceType === 'youtube' && ytPlayerRef.current) {
        const curYt = ytPlayerRef.current.getCurrentTime() || 0;
        const d = ytPlayerRef.current.getDuration() || duration || 0;
        const clamped = Math.max(0, Math.min(d || target, target));
        if (silenceSkipRef.current && clamped - curYt <= -1.8) {
          adaptiveTrackerRef.current.notifyRewind(Date.now());
        }
        ytPlayerRef.current.seekTo(clamped, true);
        setCurrentTime(clamped);
        return;
      }
      const el = videoRef.current;
      if (!el) return;
      const prevTime = el.currentTime;
      const clamped = Math.max(0, Math.min(el.duration || duration || 0, target));
      if (silenceSkipRef.current && clamped - prevTime <= -1.8) {
        adaptiveTrackerRef.current.notifyRewind(Date.now());
      }
      el.currentTime = clamped;
      setCurrentTime(clamped);
      bumpControls();
    },
    [video?.sourceType, duration, bumpControls]
  );

  const seekRelative = useCallback(
    (delta: number) => {
      if (video?.sourceType === 'youtube' && ytPlayerRef.current) {
        const cur = ytPlayerRef.current.getCurrentTime() || 0;
        seekTo(cur + delta);
        triggerOsd(`${delta > 0 ? '+' : ''}${delta}s`);
        return;
      }
      const el = videoRef.current;
      if (!el) return;
      const next = el.currentTime + delta;
      seekTo(next);
      if (delta < 0 && video && (el.duration || duration) > 0) {
        onBumpHeatmap(video.id, Math.max(0, next), el.duration || duration, 2);
      }
      triggerOsd(`${delta > 0 ? '+' : ''}${delta}s`);
    },
    [seekTo, triggerOsd, video, duration, onBumpHeatmap]
  );

  // 1-Click A–B Study Clip Exporter (.webm with video + audio, full lifecycle cleanup!)
  const exportAbClip = useCallback(() => {
    const el = videoRef.current as (HTMLVideoElement & { captureStream?: () => MediaStream }) | null;
    if (!el || !video || video.sourceType === 'youtube') {
      triggerOsd('Clip export requires local or demo video');
      return;
    }
    if (abRange.a === null || abRange.b === null || abRange.b <= abRange.a + 0.4) {
      triggerOsd('Set an A–B loop first ([ and ])');
      return;
    }
    if (typeof el.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      triggerOsd('Clip recording unsupported in this browser');
      return;
    }
    if (isRecordingClip) return;

    const startA = abRange.a;
    const endB = abRange.b;
    setIsRecordingClip(true);
    triggerOsd(`Recording Clip ${formatTime(startA)} → ${formatTime(endB)}...`);

    try {
      const chunks: BlobPart[] = [];
      const stream = el.captureStream();
      const mimeType =
        typeof MediaRecorder.isTypeSupported === 'function' &&
        MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      clipRecorderRef.current = recorder;

      const prevRate = el.playbackRate;
      const cleanup = () => {
        if (clipIntervalRef.current) {
          window.clearInterval(clipIntervalRef.current);
          clipIntervalRef.current = null;
        }
        clipRecorderRef.current = null;
        el.playbackRate = prevRate;
        if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setIsRecordingClip(false);
      };

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => {
        cleanup();
        triggerOsd('Clip recording failed');
      };
      recorder.onstop = () => {
        cleanup();
        if (chunks.length === 0) return;
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const safe = video.title.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 32);
        a.download = `${safe}_clip_${formatTime(startA).replace(/:/g, '-')}_${formatTime(endB).replace(/:/g, '-')}.webm`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        triggerOsd('Study Clip (.webm) downloaded!');
      };

      el.playbackRate = 1;
      el.currentTime = startA;
      recorder.start(200);
      el.play().catch(() => {});

      clipIntervalRef.current = window.setInterval(() => {
        if (!videoRef.current || videoRef.current.currentTime >= endB || videoRef.current.ended) {
          if (clipIntervalRef.current) {
            window.clearInterval(clipIntervalRef.current);
            clipIntervalRef.current = null;
          }
          videoRef.current?.pause();
          if (recorder.state !== 'inactive') recorder.stop();
        }
      }, 100);
    } catch {
      if (autoAdvanceTimerRef.current) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setIsRecordingClip(false);
      triggerOsd('Could not start clip recording');
    }
  }, [video, abRange, isRecordingClip, triggerOsd]);

  const stepFrame = useCallback(
    (dir: 1 | -1) => {
      const el = videoRef.current;
      if (!el) return;
      el.pause();
      const next = Math.max(0, Math.min(el.duration || 0, el.currentTime + dir * (1 / 30)));
      el.currentTime = next;
      setCurrentTime(next);
      triggerOsd(`Frame ${dir > 0 ? '+1' : '-1'} · ${formatTime(next, true)}`);
    },
    [triggerOsd]
  );

  const toggleFullscreen = useCallback(() => {
    const node = stageRef.current;
    if (!node) return;
    if (document.fullscreenElement) {
      setIsPseudoFullscreen(false);
      document.exitFullscreen().catch(() => {});
      return;
    }
    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
      return;
    }
    if (typeof node.requestFullscreen === 'function') {
      let settled = false;
      const fallbackTimer = window.setTimeout(() => {
        if (!settled && !document.fullscreenElement) {
          settled = true;
          setIsPseudoFullscreen(true);
        }
      }, 160);
      try {
        const res = node.requestFullscreen();
        if (res && typeof res.then === 'function') {
          res
            .then(() => {
              window.clearTimeout(fallbackTimer);
              if (!settled && !document.fullscreenElement) {
                settled = true;
                setIsPseudoFullscreen(true);
              }
            })
            .catch(() => {
              window.clearTimeout(fallbackTimer);
              if (!settled) {
                settled = true;
                setIsPseudoFullscreen(true);
              }
            });
        }
      } catch {
        window.clearTimeout(fallbackTimer);
        setIsPseudoFullscreen(true);
      }
    } else {
      setIsPseudoFullscreen(true);
    }
  }, [isPseudoFullscreen]);

  const handleToggleTheater = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
    }
    setTheaterAnimActive(true);
    window.setTimeout(() => setTheaterAnimActive(false), 460);
    onToggleTheater();
    triggerOsd(theaterMode ? 'Default View' : 'Theater Mode');
  }, [onToggleTheater, theaterMode, isPseudoFullscreen, triggerOsd]);

  const handleCycleLoop = useCallback(() => {
    // Matches App.tsx order: off -> single -> playlist -> off
    const nextLabel =
      loopMode === 'off'
        ? 'Loop: Single Video'
        : loopMode === 'single'
        ? 'Loop: Playlist'
        : 'Loop: Off';
    onCycleLoopMode();
    triggerOsd(nextLabel);
  }, [loopMode, onCycleLoopMode, triggerOsd]);

  const handleOpenNotebookMode = useCallback(() => {
    setShowSpeedMenu(false);
    setShowCcMenu(false);
    setLeftStudioOpen(false);
    if (!isFullscreen) {
      toggleFullscreen();
    }
    setNotebookPipOpen(true);
    setNotebookPipSize((prev) => (prev === 'minimized' ? 'normal' : prev));
    setNotebookMode(true);
  }, [isFullscreen, toggleFullscreen]);

  const startNotebookPipDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const pipEl = viewportRef.current;
    const hostEl = pipEl?.offsetParent as HTMLElement | null;
    if (!pipEl || !hostEl) return;

    e.preventDefault();
    e.stopPropagation();
    const hostRect = hostEl.getBoundingClientRect();
    const pipRect = pipEl.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startLeft = pipRect.left - hostRect.left;
    const startTop = pipRect.top - hostRect.top;
    const pipW = pipRect.width;
    const pipH = pipRect.height;

    setNotebookPipDragging(true);

    const onMove = (ev: PointerEvent) => {
      const nextX = Math.max(
        8,
        Math.min(hostRect.width - pipW - 8, Math.round(startLeft + (ev.clientX - startClientX)))
      );
      const nextY = Math.max(
        52,
        Math.min(hostRect.height - pipH - 8, Math.round(startTop + (ev.clientY - startClientY)))
      );
      setNotebookPipPos({ x: nextX, y: nextY });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setNotebookPipDragging(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);

  const handleCloseNotebookPip = useCallback(() => {
    setNotebookPipOpen(false);
    videoRef.current?.pause();
    ytPlayerRef.current?.pauseVideo();
    try {
      ytFallbackIframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
        '*'
      );
    } catch {
      // ignore
    }
  }, []);

  const handleBackToVideoFromNotebook = useCallback(() => {
    setNotebookMode(false);
    setNotebookPipOpen(true);
    // Always auto-play when returning from Notebook Mode to Fullscreen Video (never stay paused!)
    window.setTimeout(() => {
      resumeDirect();
    }, 60);
  }, [resumeDirect]);

  const togglePiP = useCallback(async () => {
    setPipAnimActive(true);
    window.setTimeout(() => setPipAnimActive(false), 480);
    const el = videoRef.current;
    if (!el || video?.sourceType === 'youtube') {
      if (onActivateMiniFallback) {
        onActivateMiniFallback();
        triggerOsd('Floating Mini-Player Active');
      } else {
        triggerOsd('Native PiP requires local video');
      }
      return;
    }
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        triggerOsd('Exited Picture-in-Picture');
      } else if (document.pictureInPictureEnabled && typeof el.requestPictureInPicture === 'function') {
        if (el.readyState < 1) {
          triggerOsd('Play or load video first to open PiP');
          return;
        }
        await el.requestPictureInPicture();
        triggerOsd('Picture-in-Picture Active');
      } else if (onActivateMiniFallback) {
        onActivateMiniFallback();
        triggerOsd('Floating Mini-Player Active');
      } else {
        triggerOsd('PiP not supported in this browser');
      }
    } catch {
      if (onActivateMiniFallback) {
        onActivateMiniFallback();
        triggerOsd('Floating Mini-Player Active');
      } else {
        triggerOsd('Play video first to open PiP');
      }
    }
  }, [video?.sourceType, onActivateMiniFallback, triggerOsd]);

  const changeSpeed = useCallback(
    (nextRate: number) => {
      const isYt = video?.sourceType === 'youtube';
      const rawClamped = Math.max(0.25, Math.min(4, Math.round(nextRate * 20) / 20));
      const effectiveRate = isYt
        ? snapYouTubePlaybackRate(
            Math.min(2, rawClamped),
            ytPlayerRef.current?.getAvailablePlaybackRates?.()
          )
        : rawClamped;

      // Explicit speed selection always cancels temporary hold-2x & Smart Adaptive override synchronously
      if (spaceHeldActiveRef.current) {
        spaceHeldActiveRef.current = false;
        setIsHold2x(false);
      }
      silenceSkipRef.current = false;
      adaptiveTrackerRef.current.reset(effectiveRate);
      setAdaptiveState((prev) => (prev.active ? { ...prev, active: false, rate: effectiveRate } : prev));
      applyPlaybackRate(effectiveRate);
      onUpdateSettings((prev) => ({
        ...prev,
        playbackRate: effectiveRate,
        audioEq: prev.audioEq.silenceSkip
          ? { ...prev.audioEq, silenceSkip: false }
          : prev.audioEq,
      }));
      if (isYt) {
        if (rawClamped > 2) {
          triggerOsd('YouTube caps speed at 2× (use local video for up to 4×)');
        } else if (Math.abs(effectiveRate - rawClamped) > 0.01) {
          triggerOsd(`Speed ${effectiveRate}× (YouTube step)`);
        } else {
          triggerOsd(`Speed ${effectiveRate}×`);
        }
      } else {
        triggerOsd(`Speed ${effectiveRate.toFixed(2).replace(/\.00$/, '')}×`);
      }
    },
    [video?.sourceType, applyPlaybackRate, onUpdateSettings, triggerOsd]
  );

  const toggleClosedCaptions = useCallback(() => {
    setCcEnabled((prev) => {
      const next = !prev;
      userForcedCcOffRef.current = !next;
      triggerOsd(next ? 'Closed Captions (CC) ON' : 'Closed Captions (CC) OFF');
      return next;
    });
  }, [triggerOsd]);

  const handleImportSubtitleFile = useCallback(
    async (file: File | null | undefined) => {
      if (!file || !video || !onAddSubtitleTrack) return;
      try {
        const raw = await file.text();
        const cues = parseSubtitleText(raw);
        if (cues.length === 0) {
          onNotify('No valid captions found in that subtitle file', 'info');
          return;
        }
        const parsedMeta = parseSubtitleFilename(file.name);
        const track: SubtitleTrack = {
          id: generateId('sub'),
          label: parsedMeta.trackLabel,
          lang: parsedMeta.langCode,
          cues,
        };
        onAddSubtitleTrack(video.id, track);
        userForcedCcOffRef.current = false;
        setCcEnabled(true);
        setShowCcMenu(false);
        triggerOsd(`Loaded ${cues.length} captions`);
      } catch {
        onNotify('Could not read subtitle file', 'info');
      }
    },
    [video, onAddSubtitleTrack, onNotify, triggerOsd]
  );

  const changeVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, Math.round(vol * 100) / 100));
      const el = videoRef.current;
      if (el) {
        el.volume = clamped;
        el.muted = clamped === 0;
      }
      if (ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.setVolume(Math.round(clamped * 100));
          if (clamped === 0) ytPlayerRef.current.mute();
          else ytPlayerRef.current.unMute();
        } catch {
          // ignore
        }
      }
      latestSettingsRef.current = {
        ...latestSettingsRef.current,
        volume: clamped,
        muted: clamped === 0,
      };
      onUpdateSettings((prev) => ({ ...prev, volume: clamped, muted: clamped === 0 }));
      triggerOsd(clamped === 0 ? 'Muted' : `🔊 Volume ${Math.round(clamped * 100)}%`);
    },
    [onUpdateSettings, triggerOsd]
  );

  const changeBrightness = useCallback(
    (nextPct: number) => {
      const clamped = Math.max(35, Math.min(180, Math.round(nextPct)));
      latestSettingsRef.current = {
        ...latestSettingsRef.current,
        filters: { ...latestSettingsRef.current.filters, brightness: clamped },
      };
      onUpdateSettings((prev) => ({
        ...prev,
        filters: { ...prev.filters, brightness: clamped },
      }));
      triggerOsd(`☀ Brightness ${clamped}%`);
    },
    [onUpdateSettings, triggerOsd]
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !settings.muted;
    onUpdateSettings((prev) => ({ ...prev, muted: nextMuted }));
    triggerOsd(nextMuted ? 'Muted' : `Volume ${Math.round(settings.volume * 100)}%`);
  }, [settings.muted, settings.volume, onUpdateSettings, triggerOsd]);

  // Expose imperative controller to parent / InspectorPanel / Pomodoro timer
  useEffect(() => {
    controllerRef.current = {
      seekTo,
      togglePlay,
      play: () => {
        resumeDirect();
      },
      pause: () => {
        videoRef.current?.pause();
        ytPlayerRef.current?.pauseVideo();
        try {
          ytFallbackIframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
            '*'
          );
        } catch {
          // ignore
        }
      },
      getCurrentTime: () => ytPlayerRef.current?.getCurrentTime() ?? videoRef.current?.currentTime ?? currentTime,
      captureThumbnail: () => captureFrameDataUrl(420),
      takeScreenshot,
      setAbRange: (a, b) => onSetAbRange({ a, b }),
      getAudioBars: () => audioEngineRef.current?.getSpectrumBars(16) ?? Array(16).fill(0.05),
      exportAbClip,
    };
  }, [controllerRef, seekTo, togglePlay, resumeDirect, captureFrameDataUrl, takeScreenshot, onSetAbRange, exportAbClip]);

  // Bind OS Media Session hardware keys & lock-screen controls
  useEffect(() => {
    return bindMediaSessionHandlers({
      onPlay: () => {
        if (videoRef.current?.paused) togglePlay();
        else ytPlayerRef.current?.playVideo();
      },
      onPause: () => {
        videoRef.current?.pause();
        ytPlayerRef.current?.pauseVideo();
      },
      onPrev: onPrevVideo,
      onNext: onNextVideo,
      onSeekRelative: seekRelative,
      onSeekTo: seekTo,
    });
  }, [togglePlay, onPrevVideo, onNextVideo, seekRelative, seekTo]);

  useEffect(() => {
    updateMediaSessionPosition(duration, currentTime, settings.playbackRate, isPlaying);
  }, [duration, currentTime, settings.playbackRate, isPlaying]);

  // Global keyboard shortcuts — strict 3-mode state machine:
  //   Mode 1 (TYPING): ANY input/textarea/select/contentEditable focused -> ZERO player shortcuts fire!
  //   Mode 2 (PAUSE_EDITING): showPauseStudio === true -> ALL disruptive shortcuts (F, T, M, B, K, J, L, 0-9, Space...) SHUT OFF;
  //           ONLY safe editor shortcuts work (Ctrl+Z Undo, Ctrl+Y/Ctrl+Shift+Z Redo, Delete/Backspace selected item, Esc).
  //   Mode 3 (PLAYING / NORMAL): All study shortcuts (B, F, T, M, C, Space, J, L, etc.) work cleanly!
  useEffect(() => {
    if (miniMode || shortcutsDisabled || notebookMode) return;
    const isEditableEl = (el: Element | null): boolean => {
      if (!el || !(el instanceof HTMLElement)) return false;
      return (
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        el.isContentEditable ||
        Boolean(el.closest('[contenteditable="true"]'))
      );
    };
    const isTypingAnywhere = (target: EventTarget | null): boolean =>
      isEditableEl(target as Element | null) || isEditableEl(document.activeElement);

    const isButtonLike = (target: HTMLElement | null) =>
      Boolean(
        target &&
          (target.tagName === 'BUTTON' ||
            target.tagName === 'A' ||
            target.getAttribute('role') === 'button')
      );

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;

      // When Quick 'B' Note Overlay is open:
      // - Escape or Ctrl/Cmd+Enter saves bookmark to Studio Tools and immediately resumes video!
      // - Typing inside textarea NEVER triggers any player shortcut (including B, T, F, M, Space)!
      if (quickNoteOverlay) {
        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
          e.preventDefault();
          commitQuickBookmarkAndResume();
          return;
        }
        return;
      }

      // MODE 1 (TYPING): NEVER hijack ANY keystroke while user is typing in ANY text field!
      if (isTypingAnywhere(target)) {
        return;
      }

      // MODE 2 (PAUSE EDITING STUDIO): Lock out disruptive player shortcuts (F, T, M, B, J, L, 0-9, etc.) while editing!
      // - Tab opens the on-canvas Text Box shortcut right away (Enter = place at exact spot, Shift+Enter = new line)!
      // - Short-tap Spacebar (< 260ms) or 'K' (when idle arrow) seamlessly RESUMES/PLAYS right inside Fullscreen!
      // - Long-press Spacebar (>= 260ms) activates Hand Clone Mode to grab & duplicate elements (unlimited copies)!
      if (showPauseStudio) {
        if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          if (pauseSession.editingText) {
            pauseSession.commitEditingText();
          } else {
            pauseSession.openTextBoxAt();
          }
          return;
        }
        if (e.key === ' ') {
          if (isButtonLike(target)) return;
          e.preventDefault();
          if (!e.repeat && !pauseSpaceHoldRef.current && !pauseSession.spaceHandMode) {
            pauseSpaceActivatedRef.current = false;
            pauseSpaceHoldRef.current = window.setTimeout(() => {
              pauseSpaceHoldRef.current = null;
              pauseSpaceActivatedRef.current = true;
              pauseSession.setSpaceHandMode(true);
            }, 260);
          }
          return;
        }
        if (
          (e.key === 'k' || e.key === 'K') &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          pauseSession.tool === 'none' &&
          !pauseSession.editingText
        ) {
          e.preventDefault();
          pauseSession.requestResume();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
          const lower = e.key.toLowerCase();
          if (lower === 'z' && !e.shiftKey) {
            e.preventDefault();
            pauseSession.undo();
            return;
          }
          if (lower === 'y' || (lower === 'z' && e.shiftKey)) {
            e.preventDefault();
            pauseSession.redo();
            return;
          }
          if (lower === 'a') {
            e.preventDefault();
            pauseSession.selectAllActions();
            return;
          }
          if (lower === 'c' && pauseSession.selectedIds.length > 0) {
            e.preventDefault();
            pauseSession.copySelectedActions();
            return;
          }
          if (lower === 'x' && pauseSession.selectedIds.length > 0) {
            e.preventDefault();
            pauseSession.cutSelectedActions();
            return;
          }
          if (lower === 'v') {
            e.preventDefault();
            pauseSession.pasteClipboardActions();
            return;
          }
          if (lower === 'd' && pauseSession.selectedIds.length > 0) {
            e.preventDefault();
            pauseSession.duplicateSelectedAction();
            return;
          }
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && pauseSession.selectedIds.length > 0) {
          e.preventDefault();
          pauseSession.deleteSelectedAction();
          return;
        }
        if (
          pauseSession.selectedIds.length > 0 &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
        ) {
          e.preventDefault();
          const step = e.shiftKey ? 16 : 4;
          if (e.key === 'ArrowUp') pauseSession.nudgeSelectedActions(0, -step);
          else if (e.key === 'ArrowDown') pauseSession.nudgeSelectedActions(0, step);
          else if (e.key === 'ArrowLeft') pauseSession.nudgeSelectedActions(-step, 0);
          else if (e.key === 'ArrowRight') pauseSession.nudgeSelectedActions(step, 0);
          return;
        }
        if (e.key === 'Escape') {
          if (pauseSession.editingText) {
            e.preventDefault();
            pauseSession.setEditingText(null);
            return;
          }
          if (pauseSession.selectedIds.length > 0) {
            e.preventDefault();
            pauseSession.setSelectedIds([]);
            return;
          }
          if (pauseSession.tool !== 'none') {
            e.preventDefault();
            pauseSession.setTool('none');
            return;
          }
          if (leftStudioOpen) {
            e.preventDefault();
            setLeftStudioOpen(false);
            return;
          }
          if (isPseudoFullscreen) {
            e.preventDefault();
            setIsPseudoFullscreen(false);
            return;
          }
        }
        if (e.key === 'ArrowUp' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          if (e.shiftKey) {
            changeBrightness(latestSettingsRef.current.filters.brightness + 5);
          } else {
            changeVolume((latestSettingsRef.current.muted ? 0 : latestSettingsRef.current.volume) + 0.05);
          }
          return;
        }
        if (e.key === 'ArrowDown' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          if (e.shiftKey) {
            changeBrightness(latestSettingsRef.current.filters.brightness - 5);
          } else {
            changeVolume((latestSettingsRef.current.muted ? 0 : latestSettingsRef.current.volume) - 0.05);
          }
          return;
        }
        // Shut off every single playback/viewport shortcut (F, T, M, B, C, K, J, L, etc.) while Pause Editing Studio is active!
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (leftStudioOpen) {
          e.preventDefault();
          setLeftStudioOpen(false);
          return;
        }
        if (isPseudoFullscreen) {
          e.preventDefault();
          setIsPseudoFullscreen(false);
          return;
        }
      }

      if (e.key === ' ') {
        if (isButtonLike(target)) return;
        e.preventDefault();
        if (e.repeat) return;
        spaceHeldActiveRef.current = false;
        if (spaceHoldTimerRef.current) window.clearTimeout(spaceHoldTimerRef.current);
        // 480ms hold threshold (like YouTube) so normal human Spacebar taps ALWAYS toggle Play/Pause cleanly!
        spaceHoldTimerRef.current = window.setTimeout(() => {
          spaceHoldTimerRef.current = null;
          spaceHeldActiveRef.current = true;
          setIsHold2x(true);
          if (video?.sourceType === 'youtube' && ytPlayerRef.current) {
            try {
              ytPlayerRef.current.playVideo();
              ytPlayerRef.current.setPlaybackRate(2.0);
            } catch {
              // ignore
            }
            return;
          }
          const el = videoRef.current;
          if (!el) return;
          if (el.paused) {
            el.play().catch(() => {});
          }
          el.defaultPlaybackRate = 2.0;
          el.playbackRate = 2.0;
        }, 480);
        return;
      }

      // Layout-independent speed shortcuts (< / > OR Shift+Comma / Shift+Period even with Hindi/Gujarati IME active)
      if (e.key === '<' || (e.shiftKey && e.code === 'Comma')) {
        e.preventDefault();
        changeSpeed(settings.playbackRate - 0.25);
        return;
      }
      if (e.key === '>' || (e.shiftKey && e.code === 'Period')) {
        e.preventDefault();
        changeSpeed(settings.playbackRate + 0.25);
        return;
      }

      switch (e.key) {
        case 'k':
        case 'K':
          e.preventDefault();
          togglePlay();
          break;
        case 'x':
        case 'X':
          e.preventDefault();
          if (video) {
            onToggleComplete(video.id);
            triggerOsd(video.completed ? 'Marked Unwatched' : 'Lesson Completed!');
          }
          break;
        case 'j':
        case 'J':
          e.preventDefault();
          seekRelative(-10);
          break;
        case 'l':
        case 'L':
          e.preventDefault();
          seekRelative(10);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seekRelative(-5);
          break;
        case 'ArrowRight':
          e.preventDefault();
          seekRelative(5);
          break;
        case 'ArrowUp':
          e.preventDefault();
          if (e.shiftKey) {
            changeBrightness(latestSettingsRef.current.filters.brightness + 5);
          } else {
            changeVolume((latestSettingsRef.current.muted ? 0 : latestSettingsRef.current.volume) + 0.05);
          }
          break;
        case 'ArrowDown':
          e.preventDefault();
          if (e.shiftKey) {
            changeBrightness(latestSettingsRef.current.filters.brightness - 5);
          } else {
            changeVolume((latestSettingsRef.current.muted ? 0 : latestSettingsRef.current.volume) - 0.05);
          }
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          toggleMute();
          break;
        case ',':
          e.preventDefault();
          stepFrame(-1);
          break;
        case '.':
          e.preventDefault();
          stepFrame(1);
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          toggleFullscreen();
          break;
        case 't':
        case 'T':
          e.preventDefault();
          handleToggleTheater();
          break;
        case 'i':
        case 'I':
          e.preventDefault();
          togglePiP();
          break;
        case 'c':
        case 'C':
          e.preventDefault();
          toggleClosedCaptions();
          break;
        case 'b':
        case 'B':
          e.preventDefault();
          openQuickBookmarkNote();
          break;
        case 'S':
          if (e.shiftKey) {
            e.preventDefault();
            takeScreenshot();
          }
          break;
        case '[': {
          e.preventDefault();
          const t = videoRef.current?.currentTime ?? 0;
          onSetAbRange({ a: t, b: abRange.b && abRange.b > t ? abRange.b : null });
          triggerOsd(`Loop A set @ ${formatTime(t)}`);
          break;
        }
        case ']': {
          e.preventDefault();
          const t = videoRef.current?.currentTime ?? 0;
          const a = abRange.a ?? Math.max(0, t - 5);
          if (t > a + 0.3) {
            onSetAbRange({ a, b: t });
            triggerOsd(`A-B Loop: ${formatTime(a)} → ${formatTime(t)}`);
          }
          break;
        }
        case '\\':
          e.preventDefault();
          onSetAbRange({ a: null, b: null });
          triggerOsd('A-B Loop Cleared');
          break;
        case 'n':
        case 'N':
          e.preventDefault();
          onNextVideo();
          break;
        case 'p':
        case 'P':
          e.preventDefault();
          onPrevVideo();
          break;
        case 'd':
        case 'D':
          e.preventDefault();
          setShowStatsHud((s) => !s);
          break;
        case '?':
          e.preventDefault();
          onOpenShortcuts();
          break;
        default:
          if (/^[0-9]$/.test(e.key) && duration > 0) {
            e.preventDefault();
            const pct = Number(e.key) / 10;
            seekTo(duration * pct);
            triggerOsd(`Jump to ${Number(e.key) * 10}%`);
          }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== ' ') return;
      if (showPauseStudio) {
        const target = e.target as HTMLElement | null;
        if (isTypingAnywhere(target) || isButtonLike(target)) return;
        e.preventDefault();
        if (pauseSpaceHoldRef.current) {
          window.clearTimeout(pauseSpaceHoldRef.current);
          pauseSpaceHoldRef.current = null;
        }
        const wasLongHoldClone = pauseSpaceActivatedRef.current || pauseSession.spaceHandMode;
        pauseSpaceActivatedRef.current = false;
        pauseSession.setSpaceHandMode(false);
        // Short-tap Spacebar while paused in Fullscreen seamlessly resumes playback!
        if (!wasLongHoldClone && !pauseSession.editingText) {
          pauseSession.requestResume();
        }
        return;
      }
      if (quickNoteOverlay) return;
      const target = e.target as HTMLElement | null;
      if (isTypingAnywhere(target) || isButtonLike(target)) return;
      e.preventDefault();
      if (spaceHoldTimerRef.current) {
        window.clearTimeout(spaceHoldTimerRef.current);
        spaceHoldTimerRef.current = null;
      }
      if (spaceHeldActiveRef.current) {
        spaceHeldActiveRef.current = false;
        setIsHold2x(false);
        applyPlaybackRate(
          settings.audioEq.silenceSkip
            ? adaptiveTrackerRef.current.getCurrentRate()
            : settings.playbackRate
        );
      } else {
        togglePlay();
      }
    };

    const onWindowBlur = () => {
      if (pauseSpaceHoldRef.current) {
        window.clearTimeout(pauseSpaceHoldRef.current);
        pauseSpaceHoldRef.current = null;
      }
      pauseSession.setSpaceHandMode(false);
      if (spaceHoldTimerRef.current) {
        window.clearTimeout(spaceHoldTimerRef.current);
        spaceHoldTimerRef.current = null;
      }
      if (spaceHeldActiveRef.current) {
        spaceHeldActiveRef.current = false;
        setIsHold2x(false);
        applyPlaybackRate(
          settings.audioEq.silenceSkip
            ? adaptiveTrackerRef.current.getCurrentRate()
            : settings.playbackRate
        );
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    miniMode,
    shortcutsDisabled,
    quickNoteOverlay,
    commitQuickBookmarkAndResume,
    leftStudioOpen,
    isPseudoFullscreen,
    notebookMode,
    showPauseStudio,
    pauseSession,
    corsBypass,
    getAudioEngine,
    togglePlay,
    seekRelative,
    changeVolume,
    changeBrightness,
    settings.volume,
    settings.playbackRate,
    settings.audioEq.silenceSkip,
    applyPlaybackRate,
    toggleMute,
    stepFrame,
    changeSpeed,
    toggleFullscreen,
    handleToggleTheater,
    togglePiP,
    toggleClosedCaptions,
    video,
    openQuickBookmarkNote,
    onToggleComplete,
    takeScreenshot,
    onSetAbRange,
    abRange,
    onNextVideo,
    onPrevVideo,
    onOpenShortcuts,
    duration,
    seekTo,
    triggerOsd,
  ]);

  // Video event handlers
  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el || !video) return;
    setMediaErrorMsg(null);
    setDuration(el.duration || video.duration);
    syncVideoFrameRect();
    el.volume = settings.volume;
    el.muted = settings.muted;
    if (silenceSkipRef.current) {
      applyPlaybackRate(adaptiveRateRef.current, true);
    } else {
      applyPlaybackRate(desiredRateRef.current, false);
    }
    if (pendingSeekRef && pendingSeekRef.current !== null) {
      const target = Math.max(0, Math.min(el.duration || pendingSeekRef.current, pendingSeekRef.current));
      el.currentTime = target;
      setCurrentTime(target);
      pendingSeekRef.current = null;
    } else if (video.lastPosition > 1 && video.lastPosition < (el.duration || 0) - 2) {
      el.currentTime = video.lastPosition;
      setCurrentTime(video.lastPosition);
    }
  };

  const handleVideoError = () => {
    const el = videoRef.current;
    if (!video) return;
    // Ignore empty src while on-demand getFile() object URL is resolving
    if (video.sourceType === 'local' && !video.src) return;
    // Retry external direct URL without crossOrigin="anonymous" if server blocks CORS
    if (!corsBypass && video.sourceType === 'url') {
      setCorsBypass(true);
      triggerOsd('Playing external stream (CORS restricted)');
      return;
    }
    const code = el?.error?.code;
    // For local handle-backed videos, check if external SSD/drive was unplugged or file moved (code 1/2/4)
    if (video.sourceType === 'local' && onLocalMediaDisconnected && (code === 1 || code === 2 || code === 4)) {
      if (el?.networkState === HTMLMediaElement.NETWORK_NO_SOURCE || code === 2) {
        onLocalMediaDisconnected(video.id);
        return;
      }
    }
    if (code === 4 || code === 3) {
      setMediaErrorMsg(
        'Browser cannot decode this codec (common with MKV/HEVC/AC-3). Remux quickly with: ffmpeg -i input.mkv -c:v libx264 -c:a aac output.mp4'
      );
    } else if (video.sourceType === 'local' && onLocalMediaDisconnected) {
      onLocalMediaDisconnected(video.id);
    } else {
      setMediaErrorMsg('Could not load video source. Check the file/URL or re-import it.');
    }
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || !video) return;
    // Invariant speed guard: guarantee local playbackRate NEVER silently drifts back to 1x during playback!
    if (
      !el.paused &&
      !spaceHeldActiveRef.current &&
      !isRecordingClipRef.current &&
      !silenceSkipRef.current &&
      Math.abs(el.playbackRate - desiredRateRef.current) > 0.02
    ) {
      el.defaultPlaybackRate = desiredRateRef.current;
      el.playbackRate = desiredRateRef.current;
    }
    const t = el.currentTime;
    const d = el.duration || video.duration || 0;
    setCurrentTime(t);
    setDuration(d);
    onTimeUpdateExternal(t, d, !el.paused);

    if (el.buffered.length > 0) {
      setBufferedEnd(el.buffered.end(el.buffered.length - 1));
    }

    // Precision A-B loop check (skip looping while recording a clean clip)
    if (!isRecordingClip && abRange.a !== null && abRange.b !== null && abRange.b > abRange.a) {
      if (t >= abRange.b) {
        el.currentTime = abRange.a;
        return;
      }
    }

    // Smart Intro / Outro Auto-Skip per playlist (explicit A-B region takes precedence over auto-skip)
    const hasActiveAbLoop = abRange.a !== null && abRange.b !== null && abRange.b > abRange.a;
    if (!el.paused && !hasActiveAbLoop && !isRecordingClip && skipIntroSeconds > 0 && d > skipIntroSeconds + 2) {
      if (t < skipIntroSeconds && introSkippedVideoRef.current !== video.id) {
        introSkippedVideoRef.current = video.id;
        el.currentTime = skipIntroSeconds;
        triggerOsd(`Skipped Intro (+${skipIntroSeconds}s)`);
        return;
      }
    }
    if (!el.paused && !hasActiveAbLoop && !isRecordingClip && skipOutroSeconds > 0 && d > skipOutroSeconds + 4) {
      if (d - t <= skipOutroSeconds && outroSkippedVideoRef.current !== video.id) {
        outroSkippedVideoRef.current = video.id;
        triggerOsd(`Skipped Outro (-${skipOutroSeconds}s)`);
        onVideoProgress(video.id, d, d, 0, el.playbackRate);
        onVideoEnded();
        return;
      }
    }

    // Track real watch time every ~1 second while playing
    const now = Date.now();
    if (!el.paused && now - lastWatchTickRef.current >= 1000) {
      const delta = Math.min(3, (now - lastWatchTickRef.current) / 1000);
      lastWatchTickRef.current = now;
      onVideoProgress(video.id, t, d, delta, el.playbackRate);
    }
  };

  const handleEnded = () => {
    const el = videoRef.current;
    setIsPlaying(false);
    if (!el || !video) return;
    if (loopMode === 'single') {
      triggerFullVideoCelebration(video.title);
      el.currentTime = 0;
      el.play().catch(() => {});
      return;
    }
    onVideoProgress(video.id, el.duration || duration, el.duration || duration, 0, el.playbackRate);
    triggerFullVideoCelebration(video.title);
    if (autoAdvanceTimerRef.current) window.clearTimeout(autoAdvanceTimerRef.current);
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      onVideoEnded();
    }, 1900);
  };

  // Close Speed & CC popovers on outside click or Escape
  useEffect(() => {
    if (!showSpeedMenu && !showCcMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (showSpeedMenu && speedPopoverRef.current && !speedPopoverRef.current.contains(e.target as Node)) {
        dismissedPopoverAtRef.current = Date.now();
        setShowSpeedMenu(false);
      }
      if (showCcMenu && ccPopoverRef.current && !ccPopoverRef.current.contains(e.target as Node)) {
        dismissedPopoverAtRef.current = Date.now();
        setShowCcMenu(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSpeedMenu(false);
        setShowCcMenu(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [showSpeedMenu, showCcMenu]);

  // Single-click anywhere on video = Play / Pause (works seamlessly in Normal, Theater & Fullscreen!).
  // Double-click left/right = -10s / +10s; double-click center = Fullscreen.
  const handleVideoSingleClick = useCallback(
    (_e: React.MouseEvent<HTMLElement>) => {
      // If this click just dismissed an open Speed or CC popover, don't pause/play the video!
      if (Date.now() - dismissedPopoverAtRef.current < 260) {
        return;
      }
      if (clickTimerRef.current) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      clickTimerRef.current = window.setTimeout(() => {
        clickTimerRef.current = null;
        togglePlay();
      }, 175);
    },
    [togglePlay]
  );

  useEffect(() => {
    return () => {
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    };
  }, []);

  // Timeline hover preview & buttery pointer drag-to-scrub
  const computeTimelineRatio = (clientX: number): { ratio: number; clampedX: number } | null => {
    const bar = timelineRef.current;
    if (!bar || duration <= 0) return null;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const clampedX = Math.max(92, Math.min(rect.width - 92, clientX - rect.left));
    return { ratio, clampedX };
  };

  const updateHoverAtClientX = (clientX: number) => {
    const res = computeTimelineRatio(clientX);
    if (!res) return null;
    const hoverTime = res.ratio * duration;
    const chapter = video?.chapters.find((c) => hoverTime >= c.start && hoverTime < c.end)?.title;
    setHoverInfo({ x: res.clampedX, time: hoverTime, chapter });

    if (settings.showThumbPreview && previewVideoRef.current && previewCanvasRef.current && video?.sourceType !== 'youtube') {
      const pv = previewVideoRef.current;
      if (Math.abs(pv.currentTime - hoverTime) > 0.35 && pv.readyState >= 2) {
        pv.currentTime = hoverTime;
      }
    }
    return hoverTime;
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.timeline-marker')) return;
    const hoverTime = updateHoverAtClientX(e.clientX);
    if (hoverTime === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    seekTo(hoverTime);
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const hoverTime = updateHoverAtClientX(e.clientX);
    if (isScrubbing && hoverTime !== null) {
      seekTo(hoverTime);
    }
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    setIsScrubbing(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePreviewSeeked = () => {
    const pv = previewVideoRef.current;
    const canvas = previewCanvasRef.current;
    if (!pv || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
      ctx.drawImage(pv, 0, 0, canvas.width, canvas.height);
    } catch {
      // ignore cross-origin
    }
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX < 0.28) {
      seekRelative(-10);
      triggerStamp('« -10S', 'left');
    } else if (relX > 0.72) {
      seekRelative(10);
      triggerStamp('+10S »', 'right');
    } else {
      toggleFullscreen();
    }
  };

  // Native non-passive wheel listener on video stage (prevents page scroll! Works in Normal, Theater & Fullscreen on Local + YouTube!)
  // - Right half wheel = Volume ±5%
  // - Left half wheel = Brightness ±5%
  // - Shift + wheel = Seek ±5s
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || miniMode) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (!video || video.isEphemeral || notebookModeRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target.closest(
          '.speed-popover, .yt-cc-popover, .pause-split-sidebar, .pause-top-popover, .pause-inline-text-box, .b-note-card, .pause-confirm-card, .pause-top-ribbon-shell, .stats-hud, .cc-lookup-card'
        )
      ) {
        return;
      }
      if (Math.abs(e.deltaY) < 2) return;
      e.preventDefault();
      const dir = e.deltaY < 0 ? 1 : -1;
      if (e.shiftKey) {
        seekRelative(dir * 5);
        return;
      }
      const refBox = (viewportRef.current ?? stageEl).getBoundingClientRect();
      if (refBox.width <= 0) return;
      const relX = (e.clientX - refBox.left) / refBox.width;
      const overVolumeControl = Boolean(target && target.closest('.volume-group'));
      if (overVolumeControl || relX >= 0.5) {
        const curVol = latestSettingsRef.current.muted ? 0 : latestSettingsRef.current.volume;
        changeVolume(curVol + dir * 0.05);
      } else {
        changeBrightness(latestSettingsRef.current.filters.brightness + dir * 5);
      }
    };
    stageEl.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => stageEl.removeEventListener('wheel', onNativeWheel);
  }, [miniMode, video?.id, video?.isEphemeral, seekRelative, changeVolume, changeBrightness]);

  // Video CSS filter & transform string
  const videoStyle = useMemo<React.CSSProperties>(() => {
    const f = settings.filters;
    const filterStr = [
      `brightness(${f.brightness}%)`,
      `contrast(${f.contrast}%)`,
      `saturate(${f.saturate}%)`,
      f.sepia > 0 ? `sepia(${f.sepia}%)` : '',
      f.invert > 0 ? `invert(${f.invert}%)` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const scaleX = (f.flipH ? -1 : 1) * (f.zoom / 100);
    const scaleY = f.zoom / 100;
    const transformStr = `scale(${scaleX}, ${scaleY}) rotate(${f.rotate}deg)`;
    return { filter: filterStr, transform: transformStr };
  }, [settings.filters]);

  const videoBookmarks = useMemo(
    () => bookmarks.filter((b) => b.videoId === video?.id).sort((a, b) => a.timestamp - b.timestamp),
    [bookmarks, video?.id]
  );

  const playedPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div className={miniMode ? `mini-player-dock size-${miniSize}` : 'sp-player-stage-col'}>
      {miniMode && video && (
        <div
          className="mini-player-bar"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            onMiniDragStart?.(e);
          }}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            onMiniDragReset?.();
          }}
          title="Drag anywhere on screen to move Mini-Player (double-click to reset corner)"
          style={{ cursor: 'grab', touchAction: 'none', userSelect: 'none' }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11.5, fontWeight: 800 }}>
            <GripHorizontal size={13} style={{ flexShrink: 0, opacity: 0.7 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{video.title}</span>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
            <button className="ctrl-btn" style={{ height: 24, minWidth: 24 }} onClick={togglePlay} title="Play / Pause">
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
            </button>
            {onToggleMiniSize && (
              <button
                className="ctrl-btn"
                style={{ height: 24, minWidth: 24 }}
                onClick={onToggleMiniSize}
                title={miniSize === 'compact' ? 'Enlarge Mini-Player' : 'Shrink Mini-Player'}
              >
                {miniSize === 'compact' ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
              </button>
            )}
            <button className="ctrl-btn" style={{ height: 24, minWidth: 24 }} onClick={onExpandFromMini} title="Return to Full Player">
              <Maximize size={12} />
            </button>
            <button className="ctrl-btn" style={{ height: 24, minWidth: 24 }} onClick={onCloseMini} title="Pause & Close Mini-Player">
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Strictly Single-Row Calm Stage Topbar (NO outside Studio Tools button — Studio Tools live inside Fullscreen on Left!) */}
      {!miniMode && video && (
        <div className="sp-stage-topbar">
          <div className="sp-stage-topbar-left">
            <span className="sp-streak-hero-btn sp-player-streak-match" title="Current Study Streak">
              <span className="sp-streak-flame-wrap">
                <Flame size={15} fill="currentColor" className="sp-live-flame" />
              </span>
              <span className="sp-streak-hero-num" style={{ fontSize: 15 }}>{streakCount}</span>
            </span>
          </div>

          <div className="sp-stage-topbar-center">
            <DigitalClock variant="compact" />
          </div>

          <div className="sp-stage-topbar-right">
            {onOpenQuickMenu && (
              <button
                className="sp-mini-pill-btn"
                onClick={onOpenQuickMenu}
                title="Open Quick Menu"
                aria-label="Open menu"
                style={{ padding: '0 10px' }}
              >
                <Menu size={16} strokeWidth={2.4} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen Pause Studio Shell — Supports Smooth Split-Screen Studio Sidebar (Image 2)! */}
      <div
        ref={stageRef}
        className={`stage-pause-shell ${isFullscreen ? 'is-fullscreen' : ''} ${
          isFullscreen && showPauseStudio && leftStudioOpen ? 'has-split-studio' : ''
        } ${theaterAnimActive ? 'is-theater-anim' : ''} ${pipAnimActive ? 'is-pip-anim' : ''}`}
      >
        {/* Stage + Ambient Glow (DOM ref mutated directly — zero re-renders!) */}
        <div className={`stage-outer ${settings.ambientGlow && !miniMode && !isFullscreen ? 'has-ambient' : ''}`}>
        {settings.ambientGlow && !miniMode && !isFullscreen && (
          <div
            ref={glowRef}
            className="ambient-glow"
            style={{
              background:
                'radial-gradient(circle at 20% 25%, rgba(99,102,241,0.78), transparent 60%), radial-gradient(circle at 80% 75%, rgba(56,189,248,0.68), transparent 60%)',
            }}
          />
        )}
        <div
          className={`stage-wrap ${isFullscreen ? 'is-fullscreen' : ''} ${
            notebookMode ? 'is-notebook-mode' : ''
          } ${
            settings.ambientGlow && !miniMode && !isFullscreen ? 'ambient-on' : ''
          } ${
            isFullscreen && isPlaying && !controlsVisible && !showPauseStudio && !notebookMode ? 'yt-hide-cursor' : ''
          }`}
          onMouseMove={bumpControls}
          onMouseLeave={() => {
            if (isPlaying && !showSpeedMenu && !showCcMenu) setControlsVisible(false);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            if (e.dataTransfer.files?.length) onDropFiles(e.dataTransfer.files);
          }}
        >
          {/* Drag-drop overlay */}
          {isDragOver && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 50,
                background: 'rgba(16, 20, 32, 0.88)',
                border: '2px dashed var(--accent)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                color: '#fff',
              }}
            >
              <Upload size={40} color="#66a0c8" />
              <div style={{ fontSize: 16, fontWeight: 700 }}>Drop video (.mp4, .webm, .mkv) or subtitle (.srt, .vtt)</div>
              <div style={{ fontSize: 12.5, color: '#abcfe2' }}>100% local playback — files never leave your computer</div>
            </div>
          )}

          {/* Video Viewport (morphs smoothly into Draggable / Minimize / Maximize Corner PiP when Notebook Mode is open!) */}
          <div
            ref={viewportRef}
            className={`video-viewport ${
              notebookMode
                ? notebookPipOpen
                  ? `is-notebook-pip is-pip-${notebookPipSize} ${notebookPipDragging ? 'is-pip-dragging' : ''}`
                  : 'is-notebook-hidden'
                : ''
            }`}
            style={
              notebookMode && notebookPipOpen && notebookPipPos
                ? {
                    left: `${notebookPipPos.x}px`,
                    top: `${notebookPipPos.y}px`,
                    bottom: 'auto',
                    right: 'auto',
                  }
                : undefined
            }
            onDoubleClick={notebookMode ? undefined : handleStageDoubleClick}
          >
            {notebookMode && notebookPipOpen && video && !video.isEphemeral && (
              <div
                className={`nb-pip-chrome ${notebookPipSize === 'minimized' ? 'is-minimized' : ''}`}
                data-testid="nb-corner-pip"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={startNotebookPipDrag}
                onDoubleClick={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  setNotebookPipPos(null);
                }}
              >
                {notebookPipSize === 'minimized' ? (
                  <div className="nb-pip-min-row">
                    <span className="nb-pip-drag-pill" data-testid="nb-pip-drag-handle" title="Drag to move anywhere">
                      <GripHorizontal size={12} />
                      <span>AUDIO</span>
                    </span>
                    <button
                      type="button"
                      className="nb-pip-btn primary sm"
                      data-testid="nb-pip-play-pause"
                      onClick={togglePlay}
                      title={isPlaying ? 'Pause' : 'Play'}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? <Pause size={12} /> : <Play size={12} />}
                    </button>
                    <button
                      type="button"
                      className="nb-pip-btn sm"
                      data-testid="nb-pip-maximize"
                      onClick={() => setNotebookPipSize('normal')}
                      title="Restore Video Preview"
                      aria-label="Restore mini video"
                    >
                      <Maximize2 size={11} />
                    </button>
                    <button
                      type="button"
                      className="nb-pip-btn sm"
                      data-testid="nb-pip-expand"
                      onClick={handleBackToVideoFromNotebook}
                      title="Back to Fullscreen Video & Play"
                      aria-label="Expand back to video"
                    >
                      <ArrowUpRight size={12} />
                    </button>
                    <button
                      type="button"
                      className="nb-pip-btn danger sm"
                      data-testid="nb-pip-close"
                      onClick={handleCloseNotebookPip}
                      title="Close Mini-Video & Pause"
                      aria-label="Close mini video and pause"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="nb-pip-top" data-testid="nb-pip-drag-handle" title="Drag anywhere to move PiP (double-click to reset)">
                      <span className="nb-pip-badge">
                        <GripHorizontal size={11} />
                        <span>LIVE</span>
                      </span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          className="nb-pip-btn"
                          data-testid="nb-pip-minimize"
                          onClick={() => setNotebookPipSize('minimized')}
                          title="Minimize to compact audio pill"
                          aria-label="Minimize mini video"
                        >
                          <Minus size={12} />
                        </button>
                        <button
                          type="button"
                          className="nb-pip-btn"
                          data-testid="nb-pip-maximize"
                          onClick={() =>
                            setNotebookPipSize((s) => (s === 'maximized' ? 'normal' : 'maximized'))
                          }
                          title={notebookPipSize === 'maximized' ? 'Normal PiP size' : 'Maximize PiP size'}
                          aria-label={notebookPipSize === 'maximized' ? 'Restore PiP size' : 'Maximize PiP size'}
                        >
                          {notebookPipSize === 'maximized' ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                        </button>
                        <button
                          type="button"
                          className="nb-pip-btn"
                          data-testid="nb-pip-expand"
                          onClick={handleBackToVideoFromNotebook}
                          title="Back to Fullscreen Video & Play"
                          aria-label="Expand back to video"
                        >
                          <ArrowUpRight size={13} />
                        </button>
                        <button
                          type="button"
                          className="nb-pip-btn danger"
                          data-testid="nb-pip-close"
                          onClick={handleCloseNotebookPip}
                          title="Close Mini-Video & Pause"
                          aria-label="Close mini video and pause"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="nb-pip-bottom">
                      <button
                        type="button"
                        className="nb-pip-btn"
                        onClick={() => seekRelative(-10)}
                        title="Rewind 10s"
                        aria-label="Rewind 10 seconds"
                      >
                        <RotateCcw size={12} />
                      </button>
                      <button
                        type="button"
                        className="nb-pip-btn primary"
                        data-testid="nb-pip-play-pause"
                        onClick={togglePlay}
                        title={isPlaying ? 'Pause' : 'Play'}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                      >
                        {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                      </button>
                      <button
                        type="button"
                        className="nb-pip-btn"
                        onClick={() => seekRelative(10)}
                        title="Forward 10s"
                        aria-label="Forward 10 seconds"
                      >
                        <RotateCw size={12} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            {!video ? (
              <div style={{ textAlign: 'center', padding: 32, color: '#cecdc3' }}>
                <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>No Video Selected</div>
                <p style={{ color: '#878580', marginBottom: 16 }}>
                  Import local videos, drop a course folder, or paste a YouTube / direct video URL.
                </p>
                <button className="btn-primary" onClick={onOpenImportModal}>
                  <Upload size={15} /> Import Media
                </button>
              </div>
            ) : video.isEphemeral ? (
              <div style={{ textAlign: 'center', padding: 32, color: '#cecdc3', maxWidth: 500 }}>
                <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 8, textTransform: 'uppercase' }}>
                  {hasPersistentFolder
                    ? 'Reconnect Saved Folder (1 Click)'
                    : video.hasFileHandle
                    ? 'Reconnect Saved Video (1 Click)'
                    : 'Connect This Video'}
                </div>
                <p style={{ color: '#a3a19b', fontSize: 13.5, lineHeight: 1.55, marginBottom: 16 }}>
                  {hasPersistentFolder
                    ? `Direct Folder Playback is ready with your progress (${formatTime(video.lastPosition)}) intact and 0 B duplicate browser copies. Click once to grant read-only folder access (if using an external SSD, plug it in first).`
                    : video.hasFileHandle
                    ? `Your saved file handle and progress (${formatTime(video.lastPosition)}) are intact. Click once to grant read-only access and stream directly from disk.`
                    : `Your progress (${formatTime(video.lastPosition)}) is safe. Choose the folder (or external SSD folder) that holds this playlist's videos. Nothing will be removed.`}
                </p>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {hasPersistentFolder && (
                    <button className="btn-primary" disabled={reconnectBusy} onClick={onRegrantFolderAccess}>
                      <FolderKey size={15} /> {reconnectBusy ? 'Looking for your videos…' : 'Reconnect Folder'}
                    </button>
                  )}
                  {supportsFileSystemAccess() && (
                    <button
                      className={hasPersistentFolder || video.hasFileHandle ? 'btn-secondary' : 'btn-primary'}
                      disabled={reconnectBusy}
                      onClick={onChooseFolder}
                    >
                      <FolderOpen size={15} /> Choose Folder…
                    </button>
                  )}
                  {video.hasFileHandle && onUnlockLocalFile && (
                    <button className={hasPersistentFolder ? 'btn-secondary' : 'btn-primary'} onClick={() => onUnlockLocalFile(video.id)}>
                      <FolderKey size={15} /> Reconnect Video File
                    </button>
                  )}
                  <button
                    className="btn-secondary"
                    onClick={onOpenImportModal}
                  >
                    <Upload size={15} /> Link Files / Folder
                  </button>
                </div>
              </div>
            ) : video.sourceType === 'youtube' && video.youtubeId ? (
              <div className="yt-embed-shell" style={{ filter: videoStyle.filter }}>
                {mediaErrorMsg && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      zIndex: 35,
                      background: 'rgba(10, 12, 18, 0.92)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 28,
                      textAlign: 'center',
                      color: '#f8fafc',
                      gap: 12,
                    }}
                  >
                    <img
                      src={`https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      style={{
                        width: 240,
                        height: 135,
                        objectFit: 'cover',
                        borderRadius: 10,
                        border: '2px solid rgba(255,255,255,0.2)',
                      }}
                    />
                    <div style={{ fontSize: 16, fontWeight: 800, maxWidth: 460 }}>{video.title}</div>
                    <p style={{ maxWidth: 440, margin: 0, fontSize: 13, color: '#cbd5e1', lineHeight: 1.5 }}>
                      This YouTube channel blocked playing inside other websites. Open it directly on YouTube or import a local file.
                    </p>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                      <a
                        href={`https://www.youtube.com/watch?v=${video.youtubeId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-primary"
                        style={{ textDecoration: 'none', height: 36, padding: '0 16px', fontSize: 13 }}
                      >
                        Open on YouTube ↗
                      </a>
                      <button className="btn-secondary" style={{ height: 36, fontSize: 13 }} onClick={onOpenImportModal}>
                        <Upload size={14} /> Import Local Video
                      </button>
                    </div>
                  </div>
                )}
                {ytApiFallback ? (
                  <iframe
                    ref={ytFallbackIframeRef}
                    className="youtube-iframe"
                    src={`https://www.youtube-nocookie.com/embed/${video.youtubeId}?controls=0&rel=0&modestbranding=1&disablekb=1&fs=0&iv_load_policy=3&playsinline=1&enablejsapi=1`}
                    title={video.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    onLoad={() => {
                      try {
                        ytFallbackIframeRef.current?.contentWindow?.postMessage(
                          JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
                          '*'
                        );
                        applyPlaybackRate(desiredRateRef.current);
                      } catch {
                        // ignore
                      }
                    }}
                  />
                ) : (
                  <div ref={ytHostRef} className="youtube-iframe" />
                )}
                {/* Full-bleed clean poster cover before first play so YouTube's pre-play "Watch on YouTube / Share" icons never appear */}
                {!hasStartedPlayback && !isPlaying && (
                  <img
                    src={`https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`}
                    alt={video.title}
                    className="yt-clean-poster"
                    referrerPolicy="no-referrer"
                  />
                )}
                {/* Transparent studio click-shield: prevents hover from waking YouTube native buttons & gives 100% local-video click/double-click UX */}
                <div
                  className="yt-click-shield"
                  onMouseMove={bumpControls}
                  onClick={handleVideoSingleClick}
                  onDoubleClick={handleStageDoubleClick}
                />
              </div>
            ) : video.sourceType === 'local' && !video.src ? (
              <div style={{ textAlign: 'center', padding: 32, color: '#94a3b8', fontSize: 13, fontWeight: 700 }}>
                Opening local file stream…
              </div>
            ) : (
              <>
                {mediaErrorMsg && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      zIndex: 35,
                      background: 'rgba(10, 12, 18, 0.92)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 28,
                      textAlign: 'center',
                      color: '#f8fafc',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 16, fontWeight: 800 }}>Playback Error</div>
                    <p style={{ maxWidth: 460, margin: 0, fontSize: 13, color: '#cbd5e1', lineHeight: 1.55 }}>
                      {mediaErrorMsg}
                    </p>
                    <button className="btn-primary" onClick={onOpenImportModal}>
                      <Upload size={14} /> Import Another Video
                    </button>
                  </div>
                )}
                <video
                  key={`${video.id}-${corsBypass ? 'nocors' : 'cors'}`}
                  ref={bindVideoRef}
                  className="video-el"
                  style={videoStyle}
                  src={video.src}
                  crossOrigin={corsBypass ? undefined : 'anonymous'}
                  playsInline
                  onClick={handleVideoSingleClick}
                  onLoadedMetadata={handleLoadedMetadata}
                  onLoadedData={() => {
                    if (!spaceHeldActiveRef.current && !silenceSkipRef.current) {
                      applyPlaybackRate(desiredRateRef.current);
                    }
                  }}
                  onError={handleVideoError}
                  onTimeUpdate={handleTimeUpdate}
                  onPlay={() => {
                    const el = videoRef.current;
                    if (el) {
                      if (!spaceHeldActiveRef.current && !silenceSkipRef.current) {
                        applyPlaybackRate(desiredRateRef.current);
                      }
                      const needsAudioEngine =
                        silenceSkipRef.current ||
                        settings.audioEq.volumeBoost !== 100 ||
                        settings.audioEq.mono ||
                        settings.audioEq.bands.some((b) => b !== 0);
                      if (!corsBypass && needsAudioEngine) {
                        const engine = getAudioEngine();
                        engine.attach(el);
                        engine.applySettings(settings.audioEq);
                        engine.resume();
                      }
                    }
                    setIsPlaying(true);
                    setHasStartedPlayback(true);
                    lastWatchTickRef.current = Date.now();
                    bumpControls();
                  }}
                  onPlaying={() => {
                    if (!spaceHeldActiveRef.current && !silenceSkipRef.current) {
                      applyPlaybackRate(desiredRateRef.current);
                    }
                  }}
                  onCanPlay={() => {
                    if (!spaceHeldActiveRef.current && !silenceSkipRef.current) {
                      applyPlaybackRate(desiredRateRef.current);
                    }
                  }}
                  onSeeked={() => {
                    if (!spaceHeldActiveRef.current && !silenceSkipRef.current) {
                      applyPlaybackRate(desiredRateRef.current);
                    }
                  }}
                  onRateChange={() => {
                    const el = videoRef.current;
                    if (!el || spaceHeldActiveRef.current || isRecordingClipRef.current) return;
                    const want = silenceSkipRef.current
                      ? adaptiveRateRef.current
                      : desiredRateRef.current;
                    if (Math.abs(el.playbackRate - want) > 0.02) {
                      el.defaultPlaybackRate = want;
                      el.playbackRate = want;
                    }
                  }}
                  onPause={() => {
                    setIsPlaying(false);
                    setHasStartedPlayback(true);
                    setControlsVisible(true);
                  }}
                  onEnded={handleEnded}
                />
                {/* Hidden preview video for instant timeline hover thumbnails */}
                {settings.showThumbPreview && !corsBypass && (
                  <video
                    ref={previewVideoRef}
                    src={video.src}
                    muted
                    preload="metadata"
                    crossOrigin="anonymous"
                    onSeeked={handlePreviewSeeked}
                    onError={() => {}}
                    style={{ display: 'none' }}
                  />
                )}
              </>
            )}
          </div>

          {/* Subtle Top Video Title Overlay — HIDDEN when paused in Fullscreen Editing Studio so top Paint Ribbon stays 100% clean! */}
          {video && !miniMode && controlsVisible && !video.isEphemeral && !showPauseStudio && (
            <div className="sp-video-top-overlay">
              <span className="sp-video-top-title">{video.title}</span>
            </div>
          )}

          {/* Hidden subtitle file pickers for 1-click single & bulk playlist CC .SRT / .VTT loading */}
          <input
            ref={subtitleFileInputRef}
            type="file"
            accept=".srt,.vtt,text/vtt"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              void handleImportSubtitleFile(f);
            }}
          />
          <input
            ref={bulkSubtitleFilesInputRef}
            type="file"
            multiple
            accept=".srt,.vtt,text/vtt,application/x-subrip"
            style={{ display: 'none' }}
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              if (files.length > 0) {
                userForcedCcOffRef.current = false;
                onBulkImportSubtitles?.(files);
                setShowCcMenu(false);
              }
            }}
          />

          {/* Interactive Closed Captions (CC) + Sound Cues + Instant Word Definition & Concept Lookup */}
          {(ccEnabled || externalLookupTerm) && video && !miniMode && !video.isEphemeral && !showPauseStudio && !notebookMode && (
            <CaptionOverlay
              text={ccEnabled ? (activeCue?.text ?? embeddedCueText ?? (liveSpeechActive ? liveSpeechText : null)) : null}
              soundCue={
                ccEnabled &&
                soundCuesEnabled &&
                liveSoundCue &&
                !(activeCue?.text && /\[[^\]]+\]/.test(activeCue.text))
                  ? liveSoundCue
                  : null
              }
              emptyHint={
                ccEnabled &&
                !activeSubtitleTrack &&
                !embeddedCueText &&
                !liveSpeechText
              }
              isYouTube={video.sourceType === 'youtube'}
              controlsVisible={controlsVisible || !isPlaying || showSpeedMenu || showCcMenu}
              externalLookupTerm={externalLookupTerm}
              onExternalLookupConsumed={() => setExternalLookupTerm(null)}
              styleConfig={settings.subtitleStyle}
              lookupLang={lookupLang}
              onChangeLookupLang={setLookupLang}
              onPauseForLookup={() => {
                wasPlayingBeforeLookupRef.current = isPlayingRef.current;
                if (isPlayingRef.current) {
                  videoRef.current?.pause();
                  ytPlayerRef.current?.pauseVideo();
                }
              }}
              onResumeAfterLookup={() => {
                if (wasPlayingBeforeLookupRef.current) {
                  wasPlayingBeforeLookupRef.current = false;
                  videoRef.current?.play().catch(() => {});
                  ytPlayerRef.current?.playVideo();
                }
              }}
              onSaveTermToBookmark={(term, definition) => {
                onSaveBookmarkNote({
                  timestamp: currentTime,
                  title: `Concept: ${term}`,
                  note: definition,
                  tag: 'important',
                  thumbnail: captureFrameDataUrl(360),
                });
                onNotify(`Saved "${term}" to Bookmarks`, 'success');
              }}
              onImportSubtitleClick={
                onAddSubtitleTrack ? () => subtitleFileInputRef.current?.click() : undefined
              }
              onToggleLiveSpeech={
                speechRecognitionCtor
                  ? () => {
                      setLiveSpeechActive((v) => {
                        const next = !v;
                        triggerOsd(next ? `Live Speech CC ON (${speechLang})` : 'Live Speech CC OFF');
                        return next;
                      });
                    }
                  : undefined
              }
              liveSpeechActive={liveSpeechActive}
              liveSpeechSupported={Boolean(speechRecognitionCtor)}
            />
          )}

          {/* Center Interactive Vector Paint & Text Selection Canvas (Pixel-Locked to Rendered Video Frame!) */}
          {showPauseStudio && video && <PausePaintLayer session={pauseSession} frameRect={videoFrameRect} />}

          {/* PRO MS PAINT-STYLE TOP RIBBON BAR (Paint Tools + Studio Sidebar Icons + Capture/Calc + PDF) */}
          {isFullscreen && video && !video.isEphemeral && !miniMode && (
            <PauseTopStudioRibbon
              session={pauseSession}
              open={showPauseStudio}
              notesCount={activeVideoTotalNotes}
              timerRunning={studyTimer.running}
              studioOpen={leftStudioOpen}
              studioTab={leftStudioTab === 'fx' ? 'filters' : leftStudioTab}
              onToggleStudioTab={(tab) => {
                const mapped: InspectorTab = tab === 'filters' ? 'fx' : tab;
                if (leftStudioOpen && leftStudioTab === mapped) {
                  setLeftStudioOpen(false);
                } else {
                  setLeftStudioTab(mapped);
                  setLeftStudioOpen(true);
                }
              }}
            />
          )}

          {/* Instant 'B' Large Bookmark Note Overlay (Click outside on video / Ctrl+Enter / Esc to save to Studio Tools & Resume!) */}
          {quickNoteOverlay && !miniMode && (
            <div
              className="b-note-backdrop"
              onClick={commitQuickBookmarkAndResume}
              role="dialog"
              aria-modal="true"
              aria-label="Quick Bookmark Note"
            >
              <div className="b-note-card" onClick={(e) => e.stopPropagation()}>
                <div className="b-note-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="b-note-pill">
                      <BookmarkIcon size={13} /> BOOKMARK @ {formatTime(quickNoteOverlay.timestamp)}
                    </span>
                    <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>
                      Saved directly to Studio Tools → Notes
                    </span>
                  </div>
                  <button
                    type="button"
                    className="ctrl-btn"
                    style={{ height: 28, minWidth: 28, color: '#94a3b8' }}
                    onClick={() => {
                      setQuickNoteOverlay(null);
                      resumeDirect();
                    }}
                    title="Cancel without saving"
                  >
                    <X size={15} />
                  </button>
                </div>

                {quickNoteOverlay.thumbnail && (
                  <div className="b-note-thumb-row">
                    <img src={quickNoteOverlay.thumbnail} alt="Captured video moment" className="b-note-thumb" />
                    <div style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.5 }}>
                      <div style={{ fontWeight: 700, color: '#f8fafc', marginBottom: 3 }}>Frame Snapshot Captured</div>
                      Write your formula, explanation, or key takeaway below. Click anywhere on the video, click <strong>Save &amp; Resume</strong>, or press <strong>Ctrl+Enter</strong> / <strong>Esc</strong> to save and keep watching.
                    </div>
                  </div>
                )}

                <textarea
                  ref={quickNoteTextareaRef}
                  className="b-note-textarea"
                  placeholder="Write your study note here..."
                  value={quickNoteOverlay.note}
                  onChange={(e) =>
                    setQuickNoteOverlay((prev) => (prev ? { ...prev, note: e.target.value } : null))
                  }
                />

                <div className="b-note-footer">
                  <span style={{ fontSize: 11.5, color: '#94a3b8' }}>
                    Click outside video or press <span className="kbd">Ctrl+Enter</span> / <span className="kbd">Esc</span> to save &amp; resume
                  </span>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ height: 36, padding: '0 18px', fontSize: 13 }}
                    onClick={commitQuickBookmarkAndResume}
                  >
                    <CheckCircle2 size={15} /> Save &amp; Resume Video
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Beginner-Friendly Center Play Callout ONLY before first playback start (Local + YouTube unified!) */}
          {video && !miniMode && !isPlaying && !showPauseStudio && !hasStartedPlayback && currentTime < 0.5 && !video.isEphemeral && (
            <div className="center-play-cta">
              <button className="center-play-btn" onClick={togglePlay}>
                <Play size={20} fill="currentColor" /> Play Lesson
              </button>
            </div>
          )}

          {/* Animated Play / Pause / Double-Tap Seek Stamp */}
          {stamp && !miniMode && (
            <div
              key={stamp.id}
              className={`video-stamp ${stamp.side === 'center' ? '' : stamp.side}`}
              onAnimationEnd={() => setStamp(null)}
            >
              {stamp.label}
            </div>
          )}

          {/* Full-Video Completed Flower Shower Celebration Animation (ONLY triggers on full video completion!) */}
          {celebrationTitle && !miniMode && (
            <div className="video-celebration-overlay" role="status" aria-live="polite">
              <div className="video-flower-shower" aria-hidden="true">
                {CONFETTI_PIECES.map((p) => (
                  <span
                    key={p.id}
                    className="video-flower-petal"
                    style={
                      {
                        left: `${p.leftPct}%`,
                        fontSize: `${p.size}px`,
                        '--drift': `${p.driftX}px`,
                        '--rot': `${p.rot}deg`,
                        animationDelay: `${p.delay}s`,
                        animationDuration: `${p.duration}s`,
                      } as React.CSSProperties
                    }
                  >
                    {p.symbol}
                  </span>
                ))}
              </div>
              <div className="video-celebration-card">
                <div className="video-celebration-icon">
                  <Trophy size={26} />
                </div>
                <div className="video-celebration-eyebrow">
                  <Sparkles size={13} /> FULL VIDEO COMPLETED! <Sparkles size={13} />
                </div>
                <div className="video-celebration-title">{celebrationTitle}</div>
              </div>
            </div>
          )}

          {/* Recording Clip Indicator Pill */}
          {isRecordingClip && !miniMode && (
            <div className="silence-pill" style={{ background: '#e11d48', color: '#ffffff' }}>
              ● Recording Study Clip...
            </div>
          )}

          {/* OSD Toast */}
          {osdText && !miniMode && <div className="osd-badge">{osdText}</div>}

          {/* Hold-Space 2x Temp Speed Pill */}
          {isHold2x && !miniMode && (
            <div className="osd-badge" style={{ top: 18 }}>
              <Zap size={14} /> 2.0x HOLD SPEED
            </div>
          )}

          {/* Stable Smart Adaptive Pace Pill (Top-Right ONLY — shows live actual adaptive speed cleanly without overlap!) */}
          {settings.audioEq.silenceSkip && !showPauseStudio && !miniMode && !notebookMode && (
            <div className={`adaptive-pace-pill zone-${adaptiveState.zone}`} data-testid="smart-adaptive-pill">
              <Zap size={12} /> Smart Adaptive · {adaptiveState.label}
            </div>
          )}

          {/* Stats for Nerds HUD */}
          {showStatsHud && video && (
            <div className="stats-hud" onClick={(e) => e.stopPropagation()}>
              <div style={{ fontWeight: 700, marginBottom: 6, color: '#abcfe2', display: 'flex', justifyContent: 'space-between' }}>
                <span>Playback Telemetry</span>
                <button
                  onClick={() => setShowStatsHud(false)}
                  style={{ background: 'none', border: 'none', color: '#9ca3af', fontSize: 11, cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>
              <div className="stats-hud-row">
                <span className="stats-hud-key">Source</span>
                <span>{video.sourceType.toUpperCase()}</span>
              </div>
              <div className="stats-hud-row">
                <span className="stats-hud-key">Resolution</span>
                <span>{statsSnap.res}</span>
              </div>
              <div className="stats-hud-row">
                <span className="stats-hud-key">Timecode</span>
                <span>{formatTime(currentTime, true)}</span>
              </div>
              <div className="stats-hud-row">
                <span className="stats-hud-key">Speed / Boost</span>
                <span>
                  {settings.audioEq.silenceSkip && adaptiveState.active
                    ? `${adaptiveState.rate}x (Adaptive)`
                    : `${settings.playbackRate}x`}{' '}
                  · {settings.audioEq.volumeBoost}%
                </span>
              </div>
              <div className="stats-hud-row">
                <span className="stats-hud-key">Buffered</span>
                <span>{statsSnap.bufPct}%</span>
              </div>
              <div className="stats-hud-row">
                <span className="stats-hud-key">Frames (Drop/Tot)</span>
                <span>
                  {statsSnap.dropped} / {statsSnap.total}
                </span>
              </div>
              <div className="stats-hud-row">
                <span className="stats-hud-key">Audio RMS</span>
                <span>{statsSnap.rms}</span>
              </div>
            </div>
          )}

          {/* Unified Studio Controls Overlay (Auto-hides cleanly in Fullscreen like YouTube; replaced by Notebook Bar in Notebook Mode!) */}
          {video && !video.isEphemeral && !miniMode && !notebookMode && (
            <div
              className={`controls-overlay ${controlsVisible || !isPlaying || showSpeedMenu || showCcMenu ? '' : 'hidden'} ${showSpeedMenu || showCcMenu ? 'has-open-popover' : ''}`}
              onClick={(e) => {
                // Blur clicked control buttons so pressing physical Space always toggles Play/Pause instead of re-clicking Fullscreen!
                const btn = (e.target as HTMLElement).closest('button');
                if (btn) window.setTimeout(() => btn.blur(), 0);
              }}
            >
              {/* Buttery Pointer Drag-to-Scrub Timeline Bar */}
              <div
                ref={timelineRef}
                role="slider"
                tabIndex={0}
                aria-label="Seek timeline"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration || 0)}
                aria-valuenow={Math.round(currentTime)}
                aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
                className={`timeline-wrap ${isScrubbing ? 'is-scrubbing' : ''}`}
                onPointerDown={handleTimelinePointerDown}
                onPointerMove={handleTimelinePointerMove}
                onPointerUp={handleTimelinePointerUp}
                onPointerCancel={handleTimelinePointerUp}
                onPointerLeave={() => {
                  if (!isScrubbing) setHoverInfo(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    seekRelative(5);
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    seekRelative(-5);
                  } else if (e.key === 'Home') {
                    e.preventDefault();
                    seekTo(0);
                  } else if (e.key === 'End' && duration > 0) {
                    e.preventDefault();
                    seekTo(duration);
                  }
                }}
                style={{ touchAction: 'none' }}
              >
                {hoverInfo && (
                  <div className="hover-preview" style={{ left: hoverInfo.x }}>
                    {settings.showThumbPreview && (
                      <canvas ref={previewCanvasRef} width={168} height={94} className="hover-preview-canvas" />
                    )}
                    <div className="hover-preview-meta">
                      {formatTime(hoverInfo.time)}
                      {hoverInfo.chapter ? ` · ${hoverInfo.chapter}` : ''}
                    </div>
                  </div>
                )}

                {/* Unified Seamless Audio Waveform + Independent Personal Difficulty Heatmap */}
                {waveformPeaks ? (
                  <div className="timeline-waveform" aria-hidden="true">
                    {waveformPeaks.map((amp, idx) => {
                      const barPct = (idx / waveformPeaks.length) * 100;
                      const isPlayed = barPct <= playedPct;
                      const heatIdx = Math.min(
                        (video.heatmapBuckets?.length ?? 24) - 1,
                        Math.floor((idx / waveformPeaks.length) * (video.heatmapBuckets?.length ?? 24))
                      );
                      const heatVal = video.heatmapBuckets?.[heatIdx] ?? 0;
                      return (
                        <span
                          key={idx}
                          className={`wf-bar ${isPlayed ? 'played' : ''} ${heatVal >= 2 ? 'hot' : ''}`}
                          style={{ height: `${Math.max(14, Math.round(amp * 100))}%` }}
                        />
                      );
                    })}
                  </div>
                ) : (
                  video.heatmapBuckets &&
                  video.heatmapBuckets.some((v) => v >= 2) && (
                    <div className="timeline-waveform" aria-hidden="true" style={{ height: 10 }}>
                      {video.heatmapBuckets.map((val, idx) => (
                        <span
                          key={idx}
                          className={`wf-bar ${val >= 2 ? 'hot' : ''}`}
                          style={{ height: `${val >= 2 ? Math.min(100, val * 18) : 0}%` }}
                        />
                      ))}
                    </div>
                  )
                )}

                <div className={`timeline-track ${waveformPeaks ? 'has-waveform' : ''}`}>
                  <div className="timeline-buffered" style={{ width: `${bufferedPct}%` }} />
                  <div className="timeline-played" style={{ width: `${playedPct}%` }} />

                  {/* A-B Range Highlight */}
                  {abRange.a !== null && duration > 0 && (
                    <div
                      className="timeline-ab"
                      style={{
                        left: `${(abRange.a / duration) * 100}%`,
                        width: `${Math.max(1, (((abRange.b ?? currentTime) - abRange.a) / duration) * 100)}%`,
                      }}
                    />
                  )}

                  {/* Chapter Divider Ticks */}
                  {duration > 0 &&
                    video.chapters.slice(1).map((ch) => (
                      <div
                        key={ch.id}
                        className="timeline-chapter-tick"
                        style={{ left: `${(ch.start / duration) * 100}%` }}
                      />
                    ))}

                  {/* Bookmark Markers */}
                  {duration > 0 &&
                    videoBookmarks.map((bm) => (
                      <div
                        key={bm.id}
                        className="timeline-marker"
                        title={`${formatTime(bm.timestamp)} — ${bm.title}`}
                        style={{ left: `${(bm.timestamp / duration) * 100}%` }}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          seekTo(bm.timestamp);
                          triggerOsd(`Bookmark: ${bm.title}`);
                        }}
                      />
                    ))}

                  <div className="timeline-thumb" style={{ left: `${playedPct}%` }} />
                </div>
              </div>

              {/* YouTube-Style Clean & Fully Working Control Bar with Theme Background Icon Nests */}
              <div className="controls-row yt-controls-row">
                {/* Left cluster nested inside sleek theme capsule */}
                <div className="controls-group yt-controls-left yt-icon-nest">
                  <button
                    className="ctrl-btn yt-icon-btn"
                    onClick={togglePlay}
                    title={isPlaying ? 'Pause (Space / K)' : 'Play (Space / K)'}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
                  </button>
                  <button
                    className="ctrl-btn yt-icon-btn yt-seek10-btn"
                    onClick={() => {
                      seekRelative(-10);
                      triggerStamp('« 10s', 'left');
                    }}
                    title="Rewind 10 seconds (J)"
                    aria-label="Rewind 10 seconds"
                  >
                    <RotateCcw size={17} strokeWidth={2.2} />
                    <span className="yt-seek10-num">10</span>
                  </button>
                  <button
                    className="ctrl-btn yt-icon-btn yt-seek10-btn"
                    onClick={() => {
                      seekRelative(10);
                      triggerStamp('10s »', 'right');
                    }}
                    title="Forward 10 seconds (L)"
                    aria-label="Forward 10 seconds"
                  >
                    <RotateCw size={17} strokeWidth={2.2} />
                    <span className="yt-seek10-num">10</span>
                  </button>
                  <button
                    className="ctrl-btn yt-icon-btn"
                    onClick={onPrevVideo}
                    title="Previous Video (P)"
                    aria-label="Previous video"
                  >
                    <SkipBack size={18} fill="currentColor" />
                  </button>
                  <button
                    className="ctrl-btn yt-icon-btn"
                    onClick={onNextVideo}
                    title="Next Video (N)"
                    aria-label="Next video"
                  >
                    <SkipForward size={18} fill="currentColor" />
                  </button>

                  {/* Volume */}
                  <div className="yt-vol-group">
                    <button
                      className="ctrl-btn yt-icon-btn"
                      onClick={toggleMute}
                      title={settings.muted || settings.volume === 0 ? 'Unmute (M)' : 'Mute (M)'}
                      aria-label={settings.muted || settings.volume === 0 ? 'Unmute' : 'Mute'}
                    >
                      <YtVolumeIcon muted={settings.muted} volume={settings.volume} size={19} />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={settings.muted ? 0 : settings.volume}
                      onChange={(e) => changeVolume(parseFloat(e.target.value))}
                      className="vol-slider yt-vol-slider"
                      aria-label="Volume"
                    />
                  </div>
                  {settings.audioEq.enabled && settings.audioEq.volumeBoost > 100 && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: '#ffe033',
                        color: '#000',
                      }}
                    >
                      {settings.audioEq.volumeBoost}%
                    </span>
                  )}

                  <span className="ctrl-time yt-ctrl-time">
                    {formatTime(currentTime)} <span className="yt-time-sep">/</span> {formatTime(duration)}
                  </span>
                </div>

                {/* Bottom-Center Text Formatting Dock — ONLY shown at bottom when Studio Sidebar is CLOSED (moves to Top Ribbon when Studio Sidebar opens per Image 3!) */}
                {showPauseStudio && video && (
                  <PauseBottomStudioBar session={pauseSession} studioOpen={leftStudioOpen} />
                )}

                {/* Right cluster: Closed Captions (CC) + Bookmarks + Snapshot + Loop + Settings + PiP + Theater + Fullscreen */}
                <div className="controls-group yt-controls-right yt-icon-nest">
                  {/* Closed Captions (CC) Toggle + Options Popover */}
                  <div className="popover-anchor" ref={ccPopoverRef} onClick={(e) => e.stopPropagation()}>
                    <button
                      className={`ctrl-btn yt-icon-btn yt-cc-btn ${ccEnabled ? 'yt-active-red is-cc-on' : ''}`}
                      onClick={() => {
                        if (!ccEnabled) {
                          setCcEnabled(true);
                          triggerOsd('Closed Captions (CC) ON');
                          if (!activeSubtitleTrack && video?.sourceType !== 'youtube') {
                            setShowCcMenu(true);
                          }
                        } else {
                          setShowCcMenu((s) => !s);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        toggleClosedCaptions();
                        setShowCcMenu(false);
                      }}
                      title="Closed Captions & Concept Lookup (C)"
                      aria-label="Closed Captions"
                      aria-pressed={ccEnabled}
                    >
                      <Captions size={19} />
                    </button>

                    {showCcMenu && (
                      <div className="speed-popover yt-cc-popover">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: '#ffffff' }}>Closed Captions (CC)</span>
                          <button
                            type="button"
                            className={`yt-switch ${ccEnabled ? 'on' : ''}`}
                            style={{ border: 'none', cursor: 'pointer' }}
                            onClick={() => {
                              toggleClosedCaptions();
                            }}
                            aria-label="Toggle Closed Captions"
                          >
                            <span className="yt-switch-knob" />
                          </button>
                        </div>

                        <div style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 8, lineHeight: 1.4 }}>
                          Same-language captions with sound cues (<em>[music]</em>). Click or highlight any word for English / हिन्दी / ગુજરાતી definitions.
                        </div>

                        {/* Quick Concept Lookup Search (works on YouTube & local videos even without .SRT!) */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const term = quickLookupInput.trim();
                            if (term.length >= 2) {
                              setExternalLookupTerm(term);
                              setQuickLookupInput('');
                              setShowCcMenu(false);
                            }
                          }}
                          style={{ display: 'flex', gap: 5, marginBottom: 8 }}
                        >
                          <input
                            type="text"
                            value={quickLookupInput}
                            onChange={(e) => setQuickLookupInput(e.target.value)}
                            placeholder="Lookup concept (e.g. trigonometry)…"
                            aria-label="Quick concept lookup"
                            style={{
                              flex: 1,
                              minWidth: 0,
                              height: 28,
                              padding: '0 8px',
                              borderRadius: 7,
                              border: '1px solid rgba(255,255,255,0.18)',
                              background: 'rgba(255,255,255,0.07)',
                              color: '#ffffff',
                              fontSize: 11,
                            }}
                          />
                          <button
                            type="submit"
                            style={{
                              height: 28,
                              padding: '0 9px',
                              borderRadius: 7,
                              border: 'none',
                              background: '#6366f1',
                              color: '#ffffff',
                              fontSize: 11,
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              cursor: 'pointer',
                            }}
                          >
                            <Search size={12} /> Go
                          </button>
                        </form>

                        {/* Caption Font Size & Timing Offset Quick Controls */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 8 }}>
                          <span style={{ fontSize: 10.5, color: '#cbd5e1', fontWeight: 700 }}>Text Size</span>
                          <div style={{ display: 'flex', gap: 3 }}>
                            {(
                              [
                                ['S', 15],
                                ['M', 19],
                                ['L', 23],
                                ['XL', 27],
                              ] as const
                            ).map(([lbl, px]) => (
                              <button
                                key={lbl}
                                type="button"
                                onClick={() =>
                                  onUpdateSettings((prev) => ({
                                    ...prev,
                                    subtitleStyle: { ...prev.subtitleStyle, fontSize: px },
                                  }))
                                }
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  border: '1px solid rgba(255,255,255,0.16)',
                                  background:
                                    settings.subtitleStyle.fontSize === px ? '#ff0033' : 'rgba(255,255,255,0.06)',
                                  color: '#ffffff',
                                  fontSize: 10,
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>

                        {video && video.subtitleTracks.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 8 }}>
                            <span style={{ fontSize: 10.5, color: '#cbd5e1', fontWeight: 700 }}>
                              Sync: {settings.subtitleStyle.timeOffset > 0 ? `+${settings.subtitleStyle.timeOffset}s` : `${settings.subtitleStyle.timeOffset}s`}
                            </span>
                            <div style={{ display: 'flex', gap: 3 }}>
                              {([-0.5, 0, 0.5] as const).map((delta) => (
                                <button
                                  key={delta}
                                  type="button"
                                  onClick={() =>
                                    onUpdateSettings((prev) => ({
                                      ...prev,
                                      subtitleStyle: {
                                        ...prev.subtitleStyle,
                                        timeOffset:
                                          delta === 0
                                            ? 0
                                            : Math.max(-10, Math.min(10, Math.round((prev.subtitleStyle.timeOffset + delta) * 10) / 10)),
                                      },
                                    }))
                                  }
                                  style={{
                                    padding: '2px 6px',
                                    borderRadius: 6,
                                    border: '1px solid rgba(255,255,255,0.16)',
                                    background: 'rgba(255,255,255,0.06)',
                                    color: '#ffffff',
                                    fontSize: 10,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {delta === 0 ? 'Reset' : delta > 0 ? '+0.5s' : '-0.5s'}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {liveSpeechError && (
                          <div style={{ fontSize: 10.5, color: '#fca5a5', marginBottom: 6, lineHeight: 1.35 }}>
                            {liveSpeechError}
                          </div>
                        )}

                        {video && video.subtitleTracks.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
                            <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
                              Caption Tracks
                            </span>
                            {video.subtitleTracks.map((tr) => (
                              <button
                                key={tr.id}
                                type="button"
                                className="yt-setting-toggle-row"
                                style={{
                                  padding: '5px 8px',
                                  borderRadius: 7,
                                  background:
                                    activeSubtitleTrack?.id === tr.id
                                      ? 'rgba(255, 0, 51, 0.18)'
                                      : 'rgba(255,255,255,0.05)',
                                }}
                                onClick={() => {
                                  onSelectSubtitleTrack?.(video.id, tr.id);
                                  setCcEnabled(true);
                                  setShowCcMenu(false);
                                }}
                              >
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {tr.label} ({tr.cues.length})
                                </span>
                                {activeSubtitleTrack?.id === tr.id && (
                                  <span style={{ fontSize: 10, color: '#ff4d6d', fontWeight: 800 }}>ACTIVE</span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="yt-setting-toggle-list">
                          <button
                            type="button"
                            className="yt-setting-toggle-row"
                            onClick={() => {
                              setSoundCuesEnabled((v) => !v);
                              triggerOsd(!soundCuesEnabled ? 'Sound Cues [music] ON' : 'Sound Cues OFF');
                            }}
                          >
                            <span>Sound Cues ([music], etc.)</span>
                            <span className={`yt-switch ${soundCuesEnabled ? 'on' : ''}`}>
                              <span className="yt-switch-knob" />
                            </span>
                          </button>

                          {speechRecognitionCtor && video?.sourceType !== 'youtube' && (
                            <button
                              type="button"
                              className="yt-setting-toggle-row"
                              onClick={() => {
                                setCcEnabled(true);
                                setLiveSpeechActive((v) => {
                                  const next = !v;
                                  triggerOsd(next ? `Live Speech CC ON (${speechLang})` : 'Live Speech CC OFF');
                                  return next;
                                });
                              }}
                            >
                              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                {liveSpeechActive ? <Mic size={13} color="#4ade80" /> : <MicOff size={13} />}
                                Live Speech CC
                              </span>
                              <span className={`yt-switch ${liveSpeechActive ? 'on' : ''}`}>
                                <span className="yt-switch-knob" />
                              </span>
                            </button>
                          )}

                          {speechRecognitionCtor && liveSpeechActive && (
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', padding: '2px 0' }}>
                              {(
                                [
                                  ['en-IN', 'English (IN)'],
                                  ['hi-IN', 'हिन्दी'],
                                  ['gu-IN', 'ગુજરાતી'],
                                  ['en-US', 'English (US)'],
                                ] as const
                              ).map(([code, lbl]) => (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() => setSpeechLang(code)}
                                  style={{
                                    padding: '3px 7px',
                                    borderRadius: 6,
                                    border: '1px solid rgba(255,255,255,0.16)',
                                    background: speechLang === code ? '#ff0033' : 'rgba(255,255,255,0.06)',
                                    color: '#fff',
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          )}

                          {onAddSubtitleTrack && (
                            <button
                              type="button"
                              className="yt-setting-toggle-row"
                              style={{
                                marginTop: 4,
                                padding: '6px 8px',
                                borderRadius: 7,
                                background: 'rgba(99,102,241,0.18)',
                                justifyContent: 'center',
                                fontWeight: 700,
                              }}
                              onClick={() => subtitleFileInputRef.current?.click()}
                            >
                              <Upload size={13} /> Load .SRT / .VTT (This Video)
                            </button>
                          )}

                          {onPickBulkSubtitleFolder && (
                            <button
                              type="button"
                              className="yt-setting-toggle-row"
                              data-testid="cc-bulk-folder-btn"
                              style={{
                                marginTop: 4,
                                padding: '6px 8px',
                                borderRadius: 7,
                                background: 'rgba(34,197,94,0.2)',
                                border: '1px solid rgba(74,222,128,0.38)',
                                justifyContent: 'center',
                                fontWeight: 800,
                                color: '#bbf7d0',
                              }}
                              onClick={() => {
                                userForcedCcOffRef.current = false;
                                setShowCcMenu(false);
                                onPickBulkSubtitleFolder();
                              }}
                            >
                              <FolderOpen size={13} /> Pick Subtitle Folder (All Videos)
                            </button>
                          )}

                          {onBulkImportSubtitles && (
                            <button
                              type="button"
                              className="yt-setting-toggle-row"
                              data-testid="cc-bulk-files-btn"
                              style={{
                                marginTop: 3,
                                padding: '6px 8px',
                                borderRadius: 7,
                                background: 'rgba(255,255,255,0.08)',
                                justifyContent: 'center',
                                fontWeight: 700,
                              }}
                              onClick={() => bulkSubtitleFilesInputRef.current?.click()}
                            >
                              <Captions size={13} /> Pick All .SRT / .VTT Files (Playlist)
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    className="ctrl-btn yt-icon-btn nb-trigger-ctrl-btn"
                    data-testid="enter-notebook-mode-btn"
                    onClick={handleOpenNotebookMode}
                    title="Open Fullscreen Whiteboard Notebook Mode (Pure white infinite pages + corner Video PiP)"
                    aria-label="Open Notebook Mode"
                  >
                    <BookOpen size={17} />
                  </button>

                  <button
                    className="ctrl-btn yt-icon-btn"
                    onClick={openQuickBookmarkNote}
                    title="Pause & Write Bookmark Note (B)"
                    aria-label="Write bookmark note"
                  >
                    <BookmarkIcon size={18} />
                  </button>

                  <button
                    className="ctrl-btn yt-icon-btn"
                    onClick={() => takeScreenshot()}
                    title="HD Frame Snapshot (Shift+S)"
                    aria-label="Take HD frame snapshot"
                  >
                    <Camera size={18} />
                  </button>

                  <button
                    className={`ctrl-btn yt-icon-btn ${loopMode !== 'off' ? 'yt-active-red' : ''}`}
                    onClick={handleCycleLoop}
                    title={`Loop Mode: ${loopMode === 'off' ? 'Off' : loopMode === 'single' ? 'Single Video' : 'Playlist'}`}
                    aria-label={`Loop mode ${loopMode}`}
                  >
                    {loopMode === 'single' ? <Repeat1 size={18} /> : <Repeat size={18} />}
                  </button>

                  {/* Pro-Grade Fully Working Settings & Speed Gear Popover (Always shows live speed pill + right-click quick cycle!) */}
                  <div className="popover-anchor" ref={speedPopoverRef} onClick={(e) => e.stopPropagation()}>
                    <button
                      className={`ctrl-btn yt-icon-btn yt-settings-btn ${showSpeedMenu || settings.playbackRate !== 1 || settings.audioEq.silenceSkip ? 'yt-active-red' : ''}`}
                      onClick={() => setShowSpeedMenu((s) => !s)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        const ladder = [1, 1.25, 1.5, 1.75, 2];
                        const cur = video?.sourceType === 'youtube' ? Math.min(2, settings.playbackRate) : settings.playbackRate;
                        const nextIdx = (ladder.findIndex((r) => Math.abs(r - cur) < 0.04) + 1) % ladder.length;
                        changeSpeed(ladder[nextIdx]);
                      }}
                      title="Playback Speed & Player Settings (Click for menu · Right-click to cycle 1×→2× · < / >)"
                      aria-label="Playback settings"
                    >
                      <Settings size={18} className={showSpeedMenu ? 'yt-gear-open' : ''} />
                      <span
                        key={settings.audioEq.silenceSkip ? 'ad-auto' : `sp-${settings.playbackRate}`}
                        className={`yt-speed-badge ${settings.playbackRate === 1 && !settings.audioEq.silenceSkip ? 'is-normal' : ''}`}
                      >
                        {settings.audioEq.silenceSkip
                          ? 'AUTO'
                          : `${video?.sourceType === 'youtube' ? Math.min(2, settings.playbackRate) : settings.playbackRate}x`}
                      </span>
                    </button>
                    {showSpeedMenu && (
                      <div
                        className="speed-popover yt-settings-popover"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#ffffff' }}>
                            Playback Speed
                            {video?.sourceType === 'youtube' && (
                              <span
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 700,
                                  padding: '1px 5px',
                                  borderRadius: 5,
                                  background: 'rgba(245, 158, 11, 0.2)',
                                  color: '#fcd34d',
                                }}
                                title="YouTube IFrame API allows up to 2× max; local videos support up to 4×"
                              >
                                YT max 2×
                              </span>
                            )}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 11.5, fontFamily: 'monospace', fontWeight: 800, color: '#ff4d6d' }}>
                              {settings.audioEq.silenceSkip && adaptiveState.active
                                ? `${adaptiveState.rate}x`
                                : `${video?.sourceType === 'youtube' ? Math.min(2, settings.playbackRate) : settings.playbackRate}x`}
                            </span>
                            {(settings.playbackRate !== 1 || settings.audioEq.silenceSkip) && (
                              <button
                                type="button"
                                className="yt-speed-reset-btn"
                                onClick={() => changeSpeed(1)}
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="yt-speed-grid">
                          {SPEED_OPTIONS.map((rate) => {
                            const isYtLocked = video?.sourceType === 'youtube' && rate > 2;
                            const activeRate =
                              video?.sourceType === 'youtube'
                                ? Math.min(2, settings.playbackRate)
                                : settings.playbackRate;
                            const isActive = !settings.audioEq.silenceSkip && Math.abs(activeRate - rate) < 0.01;
                            return (
                              <button
                                key={rate}
                                type="button"
                                disabled={isYtLocked}
                                className={`yt-speed-chip ${isActive ? 'active' : ''} ${isYtLocked ? 'is-yt-locked' : ''}`}
                                onClick={() => changeSpeed(rate)}
                                title={
                                  isYtLocked
                                    ? 'YouTube allows up to 2× max — import local video for 2.5× to 4×'
                                    : `Set speed to ${rate}×`
                                }
                              >
                                {rate}x
                              </button>
                            );
                          })}
                        </div>
                        <div style={{ marginBottom: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: '#9ca3af', marginBottom: 5 }}>
                            <span>Fine tune</span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <button
                                type="button"
                                className="yt-speed-step-btn"
                                onClick={() =>
                                  changeSpeed(
                                    settings.playbackRate - (video?.sourceType === 'youtube' ? 0.25 : 0.1)
                                  )
                                }
                                aria-label="Decrease speed"
                              >
                                −
                              </button>
                              <span style={{ fontFamily: 'monospace', color: '#e2e8f0', minWidth: 40, textAlign: 'center', fontWeight: 700 }}>
                                {(video?.sourceType === 'youtube' ? Math.min(2, settings.playbackRate) : settings.playbackRate).toFixed(2)}x
                              </span>
                              <button
                                type="button"
                                className="yt-speed-step-btn"
                                onClick={() =>
                                  changeSpeed(
                                    settings.playbackRate + (video?.sourceType === 'youtube' ? 0.25 : 0.1)
                                  )
                                }
                                aria-label="Increase speed"
                              >
                                +
                              </button>
                            </div>
                          </div>
                          <input
                            type="range"
                            className="yt-speed-range"
                            min={0.25}
                            max={video?.sourceType === 'youtube' ? 2 : 4}
                            step={video?.sourceType === 'youtube' ? 0.25 : 0.05}
                            value={video?.sourceType === 'youtube' ? Math.min(2, settings.playbackRate) : settings.playbackRate}
                            onChange={(e) => changeSpeed(parseFloat(e.target.value))}
                          />
                        </div>

                        <div className="yt-setting-toggle-list">
                          <button
                            type="button"
                            className="yt-setting-toggle-row"
                            onClick={() => handleToggleSmartAdaptive(!settings.audioEq.silenceSkip)}
                          >
                            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
                              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <Zap size={13} color="#4ade80" /> Smart Adaptive
                              </span>
                              <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 500 }}>
                                Adjust to speech pace (1.0× – 2.0×)
                              </span>
                            </span>
                            <span className={`yt-switch ${settings.audioEq.silenceSkip ? 'on' : ''}`}>
                              <span className="yt-switch-knob" />
                            </span>
                          </button>

                          <button
                            type="button"
                            className="yt-setting-toggle-row"
                            onClick={() => {
                              const next = !settings.ambientGlow;
                              onUpdateSettings((prev) => ({ ...prev, ambientGlow: next }));
                              triggerOsd(next ? 'Ambient Mode ON' : 'Ambient Mode OFF');
                            }}
                          >
                            <span>Ambient Mode</span>
                            <span className={`yt-switch ${settings.ambientGlow ? 'on' : ''}`}>
                              <span className="yt-switch-knob" />
                            </span>
                          </button>

                          <button
                            type="button"
                            className="yt-setting-toggle-row"
                            onClick={() => {
                              const next = !settings.autoPlayNext;
                              onUpdateSettings((prev) => ({ ...prev, autoPlayNext: next }));
                              triggerOsd(next ? 'Auto-Play Next ON' : 'Auto-Play Next OFF');
                            }}
                          >
                            <span>Auto-Play Next</span>
                            <span className={`yt-switch ${settings.autoPlayNext ? 'on' : ''}`}>
                              <span className="yt-switch-knob" />
                            </span>
                          </button>

                          <button
                            type="button"
                            className="yt-setting-toggle-row"
                            onClick={() => {
                              const next = !showStatsHud;
                              setShowStatsHud(next);
                              triggerOsd(next ? 'Stats for Nerds ON' : 'Stats for Nerds OFF');
                            }}
                          >
                            <span>Stats for Nerds</span>
                            <span className={`yt-switch ${showStatsHud ? 'on' : ''}`}>
                              <span className="yt-switch-knob" />
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    className={`ctrl-btn yt-icon-btn yt-transform-btn ${pipAnimActive ? 'is-pulsing' : ''}`}
                    onClick={togglePiP}
                    title="Miniplayer / Picture-in-Picture (I)"
                    aria-label="Picture in Picture"
                  >
                    <PictureInPicture2 size={18} />
                  </button>

                  <button
                    className={`ctrl-btn yt-icon-btn yt-transform-btn ${theaterMode && !isFullscreen ? 'yt-active-red' : ''} ${theaterAnimActive ? 'is-pulsing' : ''}`}
                    onClick={handleToggleTheater}
                    title={theaterMode ? 'Default View (T)' : 'Theater Mode (T)'}
                    aria-label="Theater mode"
                  >
                    <YtTheaterIcon active={theaterMode} />
                  </button>

                  <button
                    className="ctrl-btn yt-icon-btn"
                    onClick={toggleFullscreen}
                    title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F) — Pause in Fullscreen for Paint & Notes'}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  >
                    <YtFullscreenIcon active={isFullscreen} />
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* Mini-Player Sleek Bottom Scrub Bar */}
          {miniMode && duration > 0 && (
            <div
              className="mini-scrub-bar"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                seekTo(ratio * duration);
              }}
              title="Click to seek"
            >
              <div className="mini-scrub-fill" style={{ width: `${playedPct}%` }} />
            </div>
          )}

          {/* Fullscreen Infinite-Page Whiteboard / Word Notebook Mode (Glides upward like scrolling down from video!) */}
          {video && !video.isEphemeral && !miniMode && (
            <FullscreenNotebookOverlay
              open={notebookMode}
              videoId={video.id}
              videoTitle={video.title}
              playlistName={playlistName}
              currentTime={currentTime}
              savedPages={video.whiteboardPages}
              pipVisible={notebookPipOpen}
              onShowPip={() => {
                setNotebookPipOpen(true);
                setNotebookPipSize('normal');
              }}
              onBackToVideo={handleBackToVideoFromNotebook}
              onPersistExportedPages={(vidId, pages) => {
                onSaveWhiteboardPages?.(vidId, pages);
              }}
              onNotify={onNotify}
            />
          )}
        </div>
        </div>

        {/* Dedicated Animated Fullscreen Split-Screen Studio Sidebar (Image 2 — ONLY opens for Bookmarks / Studio FX / Timer!) */}
        {isFullscreen && video && !video.isEphemeral && !miniMode && (
          <aside
            className={`pause-split-sidebar ${showPauseStudio && leftStudioOpen ? 'is-open' : ''}`}
            aria-label="Fullscreen Split Studio Sidebar"
            aria-hidden={!(showPauseStudio && leftStudioOpen)}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {showPauseStudio && leftStudioOpen && (
              <div className="pause-split-sidebar-inner">
                <div className="pause-split-sidebar-topbar">
                  <span className="pause-split-sidebar-title">STUDIO TOOLS</span>
                  <button
                    type="button"
                    className="cgpt-sidebar-btn pause-split-close-circle"
                    onClick={() => setLeftStudioOpen(false)}
                    title="Close sidebar"
                    aria-label="Close studio sidebar"
                  >
                    <PanelRightClose size={18} strokeWidth={2.2} />
                    <span className="cgpt-tooltip cgpt-tooltip-left">Close sidebar</span>
                  </button>
                </div>
                <div className="pause-split-sidebar-body">
                  <InspectorPanel
                    activeTab={leftStudioTab}
                    onChangeTab={setLeftStudioTab}
                    playlist={playlist}
                    video={video}
                    bookmarks={bookmarks}
                    pdfQueue={pdfQueue}
                    currentTime={currentTime}
                    isPlaying={isPlaying}
                    settings={settings}
                    studyTimer={studyTimer}
                    onToggleTimerRun={onToggleTimerRun}
                    onResetTimer={onResetTimer}
                    onSelectTimerMinutes={onSelectTimerMinutes}
                    onToggleTimerPauseOnEnd={onToggleTimerPauseOnEnd}
                    onSeekTo={seekTo}
                    onGetAudioBars={() => audioEngineRef.current?.getSpectrumBars(16) ?? Array(16).fill(0.05)}
                    onUpdateBookmark={onUpdateBookmark}
                    onDeleteBookmark={onDeleteBookmark}
                    onDeletePdfQueueItem={onDeletePdfQueueItem}
                    onExportCombinedPdf={() => onExportCombinedPdf()}
                    onUpdateSettings={onUpdateSettings}
                    onToggleSmartAdaptive={handleToggleSmartAdaptive}
                    onNotify={onNotify}
                    onClose={() => setLeftStudioOpen(false)}
                  />
                </div>
              </div>
            )}
          </aside>
        )}

        {/* Sleep Timer Complete — Inside Native Fullscreen Top-Layer (Root App handles non-fullscreen for full-window coverage!) */}
        {isNativeFullscreen &&
          !miniMode &&
          sleepBreakDurationMin !== null &&
          onSleepBreakStayPaused &&
          onSleepBreakResume &&
          onSleepBreakExtend15 && (
            <SleepBreakOverlay
              durationMin={sleepBreakDurationMin}
              containedInStage={true}
              onStayPaused={onSleepBreakStayPaused}
              onResumeVideo={onSleepBreakResume}
              onExtend15Min={onSleepBreakExtend15}
            />
          )}
      </div>
    </div>
  );
};

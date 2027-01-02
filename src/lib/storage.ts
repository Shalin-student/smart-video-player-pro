import {
  AudioEqSettings,
  DailyWatchStats,
  HubCustomization,
  PlayerAppState,
  PlayerSettings,
  Playlist,
  StudioProfile,
  SubtitleStyle,
  VideoFilters,
} from '../types/player';
import { readGame, readSeen } from '../game/read';
import { isPhoneAddress } from '../phone/files';
import { toLocalDateKey } from '../utils/format';

/** The address of a file is only good until the app is closed. */
const isFileAddress = (src: string) => src.startsWith('blob:') || isPhoneAddress(src);

const STORAGE_KEY = 'smart-video-player-pro:v2';
export const LOCAL_EPOCH_KEY = 'smart-video-player-pro:restore-epoch';

export function readLocalEpoch(): number {
  try {
    return Number(localStorage.getItem(LOCAL_EPOCH_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function writeLocalEpoch(epoch: number): void {
  try {
    localStorage.setItem(LOCAL_EPOCH_KEY, String(epoch));
  } catch {
    /* the IndexedDB check still protects us */
  }
}

export function readMirrorEpoch(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { restoreEpoch?: unknown };
    return typeof parsed?.restoreEpoch === 'number' && Number.isFinite(parsed.restoreEpoch)
      ? parsed.restoreEpoch
      : 0;
  } catch {
    return 0;
  }
}

/** When the small copy was saved. 0 = saved by an older version. */
export function readMirrorSavedAt(): number {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { savedAt?: unknown } | null;
    return typeof parsed?.savedAt === 'number' && Number.isFinite(parsed.savedAt) ? parsed.savedAt : 0;
  } catch {
    return 0;
  }
}

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  fontSize: 19,
  bgOpacity: 0.72,
  color: '#f2f0e5',
  bottomOffset: 68,
  timeOffset: 0,
};

export const DEFAULT_VIDEO_FILTERS: VideoFilters = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  sepia: 0,
  invert: 0,
  zoom: 100,
  rotate: 0,
  flipH: false,
};

export const DEFAULT_AUDIO_EQ: AudioEqSettings = {
  enabled: true,
  volumeBoost: 100,
  preset: 'flat',
  bands: [0, 0, 0, 0, 0],
  mono: false,
  silenceSkip: false,
  silenceThreshold: 0.025,
  silenceSpeed: 2.25,
};

export const DEFAULT_STUDIO_PROFILE: StudioProfile = {
  displayName: 'Learner',
  studyGoal: 'Deep Focus Mode',
  pinEnabled: false,
  signedIn: true,
};

export const DEFAULT_HUB_CUSTOMIZATION: HubCustomization = {
  hubBadge: 'PLAYLIST HUB',
  hubTitle: 'MY PLAYLISTS',
  hubSubtitle: 'Your private distraction-free study studio — stream locally, master faster, keep everything yours.',
  cardDensity: 'comfortable',
  showContinueBanner: true,
};

export const DEFAULT_SETTINGS: PlayerSettings = {
  theme: 'neobrutalism',
  playbackRate: 1.0,
  volume: 0.85,
  muted: false,
  autoPlayNext: true,
  autoCompleteThreshold: 0.95,
  ambientGlow: true,
  showThumbPreview: true,
  subtitleStyle: DEFAULT_SUBTITLE_STYLE,
  filters: DEFAULT_VIDEO_FILTERS,
  audioEq: DEFAULT_AUDIO_EQ,
  dailyGoalMinutes: 50, // the same 50 minutes that count as a streak day
  profile: DEFAULT_STUDIO_PROFILE,
  hub: DEFAULT_HUB_CUSTOMIZATION,
};

export function buildSampleDailyStats(playlists: Playlist[] = []): Record<string, DailyWatchStats> {
  const stats: Record<string, DailyWatchStats> = {};
  const today = new Date();
  const pattern = [0, 1400, 2200, 950, 0, 3100, 1850, 2700, 1200, 0, 0, 2400, 3600, 1900, 1500, 2900, 800, 0, 2100, 3300, 2600, 1750];
  for (let i = 45; i >= 1; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const secs = pattern[i % pattern.length];
    if (secs > 0) {
      const key = toLocalDateKey(d);
      const completed = secs > 2500 ? 2 : 1;
      const sessions = secs > 2000 ? 2 : 1;
      let byPlaylist: DailyWatchStats['byPlaylist'];
      if (playlists.length > 0) {
        const target = playlists[i % playlists.length];
        byPlaylist = {
          [target.id]: {
            seconds: secs,
            videosCompleted: completed,
            sessions,
            speedSum: 1.25 * 4,
            speedSamples: 4,
          },
        };
      }
      stats[key] = {
        date: key,
        seconds: secs,
        videosCompleted: completed,
        sessions,
        speedSum: 1.25 * 4,
        speedSamples: 4,
        ...(byPlaylist ? { byPlaylist } : {}),
      };
    }
  }
  return stats;
}

export function createDefaultState(): PlayerAppState {
  return {
    playlists: [],
    activePlaylistId: '',
    activeVideoId: '',
    bookmarks: [],
    pdfQueue: [],
    flashcards: [],
    dailyStats: {},
    studyPlan: [],
    settings: DEFAULT_SETTINGS,
  };
}

export function sanitizeAppState(
  parsed: Partial<PlayerAppState> | null | undefined,
  markBlobsEphemeral = true
): PlayerAppState {
  const fallback = createDefaultState();
  if (!parsed || typeof parsed !== 'object') return fallback;

  const rawPlaylists = Array.isArray(parsed.playlists) ? parsed.playlists : [];

  // Exclude legacy built-in demo course so library contains only the user's real playlists
  const playlists = rawPlaylists
    .filter(
      (pl) =>
        pl &&
        typeof pl === 'object' &&
        Array.isArray(pl.videos) &&
        pl.id !== 'pl-studio-demo'
    )
    .map((pl) => ({
      ...pl,
      videos: pl.videos
        .filter((v) => v && typeof v === 'object' && typeof v.id === 'string')
        .map((v) => ({
          ...v,
          subtitleTracks: Array.isArray(v.subtitleTracks) ? v.subtitleTracks : [],
          chapters: Array.isArray(v.chapters) ? v.chapters : [],
          ...(v.seen === undefined ? {} : { seen: readSeen(v.seen) }),
          src:
            markBlobsEphemeral && v.sourceType === 'local' && typeof v.src === 'string' && isFileAddress(v.src)
              ? ''
              : typeof v.src === 'string'
              ? v.src
              : '',
          isEphemeral:
            markBlobsEphemeral &&
            v.sourceType === 'local' &&
            (!v.src || (typeof v.src === 'string' && isFileAddress(v.src)))
              ? true
              : Boolean(v.isEphemeral),
        })),
    }));

  const validPlaylistIds = new Set(playlists.map((p) => p.id));
  const validVideoIds = new Set(playlists.flatMap((p) => p.videos.map((v) => v.id)));

  const activePlaylistId =
    parsed.activePlaylistId && validPlaylistIds.has(parsed.activePlaylistId)
      ? parsed.activePlaylistId
      : playlists[0]?.id ?? '';
  const activePl = playlists.find((p) => p.id === activePlaylistId) ?? playlists[0];
  const activeVideoId =
    activePl && parsed.activeVideoId && activePl.videos.some((v) => v.id === parsed.activeVideoId)
      ? parsed.activeVideoId
      : activePl?.videos[0]?.id ?? '';

  const rawTheme = parsed.settings?.theme as string | undefined;
  const normalizedTheme =
    rawTheme === 'dark' ? 'obsidian' : rawTheme === 'light' ? 'alabaster' : rawTheme;
  const validThemes = new Set(['obsidian', 'alabaster', 'neobrutalism', 'oled']);
  const resolvedTheme = (
    normalizedTheme && validThemes.has(normalizedTheme) ? normalizedTheme : DEFAULT_SETTINGS.theme
  ) as PlayerSettings['theme'];

  const cleanBookmarks = Array.isArray(parsed.bookmarks)
    ? parsed.bookmarks.filter((b) => b && validPlaylistIds.has(b.playlistId) && validVideoIds.has(b.videoId))
    : [];
  const cleanPdfQueue = Array.isArray(parsed.pdfQueue)
    ? parsed.pdfQueue.filter((q) => q && validPlaylistIds.has(q.playlistId) && validVideoIds.has(q.videoId))
    : [];
  const cleanFlashcards = Array.isArray(parsed.flashcards)
    ? parsed.flashcards.filter((c) => c && validPlaylistIds.has(c.playlistId) && validVideoIds.has(c.videoId))
    : [];
  const cleanStudyPlan = Array.isArray(parsed.studyPlan)
    ? parsed.studyPlan.filter((s) => s && validPlaylistIds.has(s.playlistId) && validVideoIds.has(s.videoId))
    : [];

  const rawHubSubtitle = parsed.settings?.hub?.hubSubtitle;
  const upgradedSubtitle =
    !rawHubSubtitle ||
    rawHubSubtitle === 'Local videos and study notes stay on this device — clean, fast, and distraction-free.'
      ? DEFAULT_HUB_CUSTOMIZATION.hubSubtitle
      : rawHubSubtitle;

  const game = readGame(parsed.game);
  return {
    playlists,
    activePlaylistId,
    activeVideoId,
    ...(game ? { game } : {}),
    bookmarks: cleanBookmarks,
    pdfQueue: cleanPdfQueue,
    flashcards: cleanFlashcards,
    dailyStats:
      parsed.dailyStats && typeof parsed.dailyStats === 'object' ? parsed.dailyStats : {},
    studyPlan: cleanStudyPlan,
    settings: {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings ?? {}),
      theme: resolvedTheme,
      subtitleStyle: {
        ...DEFAULT_SUBTITLE_STYLE,
        ...(parsed.settings?.subtitleStyle ?? {}),
      },
      filters: {
        ...DEFAULT_VIDEO_FILTERS,
        ...(parsed.settings?.filters ?? {}),
      },
      audioEq: {
        ...DEFAULT_AUDIO_EQ,
        ...(parsed.settings?.audioEq ?? {}),
      },
      profile: {
        ...DEFAULT_STUDIO_PROFILE,
        ...(parsed.settings?.profile ?? {}),
      },
      hub: {
        ...DEFAULT_HUB_CUSTOMIZATION,
        ...(parsed.settings?.hub ?? {}),
        hubSubtitle: upgradedSubtitle,
      },
    },
  };
}

export function loadAppState(): PlayerAppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<PlayerAppState>;
    return sanitizeAppState(parsed, true);
  } catch {
    return createDefaultState();
  }
}

// Lightweight localStorage mirror strips large inline image data URLs so localStorage never overflows 5MB
// (full thumbnails & cover images persist cleanly inside 100MB+ IndexedDB).
// After a restore or reset, `savedAt` is the epoch, the same value as in the full copy.
export function saveAppState(state: PlayerAppState, sessionEpoch: number, savedAt = sessionEpoch): boolean {
  if (readLocalEpoch() > sessionEpoch) return false;
  try {
    const compact: PlayerAppState & { restoreEpoch: number; savedAt: number } = {
      ...state,
      playlists: state.playlists.map((pl) => ({
        ...pl,
        coverThumbnail: pl.coverThumbnail?.startsWith('data:image/') ? undefined : pl.coverThumbnail,
        videos: pl.videos.map((v) => ({
          ...v,
          notebookSnapshots: undefined,
          whiteboardPages: undefined,
        })),
      })),
      bookmarks: state.bookmarks.map((b) => ({
        ...b,
        thumbnail: b.thumbnail && b.thumbnail.length > 32000 ? undefined : b.thumbnail,
      })),
      // Full queued PDF captures live safely in IndexedDB; strip heavy base64 from 5MB localStorage mirror
      pdfQueue: [],
      flashcards: state.flashcards.map((c) => ({
        ...c,
        thumbnail: c.thumbnail && c.thumbnail.length > 32000 ? undefined : c.thumbnail,
      })),
      settings: {
        ...state.settings,
        profile: {
          ...state.settings.profile,
          avatarDataUrl:
            state.settings.profile?.avatarDataUrl && state.settings.profile.avatarDataUrl.length > 32000
              ? undefined
              : state.settings.profile?.avatarDataUrl,
        },
      },
      restoreEpoch: sessionEpoch,
      savedAt,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    return true;
  } catch {
    return false;
  }
}

/** Minimum focused watch time in a single day required to count as a streak day (50 minutes). */
export const STREAK_MIN_SECONDS = 50 * 60;

/** Days in a row with enough study. A day that a shield has saved does not count, but it does not break the row either. */
export function calculateStreaks(
  dailyStats: Record<string, DailyWatchStats>,
  minSeconds: number = STREAK_MIN_SECONDS,
  today: Date = new Date(),
  frozen: readonly string[] = []
): {
  current: number;
  best: number;
  todaySeconds: number;
  todayQualified: boolean;
  minSeconds: number;
} {
  const todayKey = toLocalDateKey(today);
  const todaySeconds = dailyStats[todayKey]?.seconds ?? 0;
  const todayQualified = todaySeconds >= minSeconds;
  const saved = new Set(frozen);
  const counts = (key: string) => (dailyStats[key]?.seconds ?? 0) >= minSeconds;

  let current = 0;
  const cursor = new Date(today);
  if (!todayQualified) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (true) {
    const key = toLocalDateKey(cursor);
    if (counts(key)) current++;
    else if (!saved.has(key)) break;
    cursor.setDate(cursor.getDate() - 1);
  }

  const activeDates = [
    ...Object.values(dailyStats)
      .filter((d) => d.seconds >= minSeconds)
      .map((d) => d.date),
    ...frozen.filter((key) => !counts(key)),
  ].sort();

  let best = current;
  let run = 0;
  let prevTime = 0;
  for (const dateStr of activeDates) {
    const t = new Date(`${dateStr}T00:00:00`).getTime();
    if (!prevTime || Math.round((t - prevTime) / 86400000) !== 1) run = 0;
    if (counts(dateStr)) run++;
    if (run > best) best = run;
    prevTime = t;
  }

  return { current, best, todaySeconds, todayQualified, minSeconds };
}

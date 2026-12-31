import { version as APP_VERSION } from '../../package.json';
import {
  AudioEqSettings,
  Bookmark,
  BookmarkTag,
  DailyWatchStats,
  Flashcard,
  FlashcardStatus,
  HubCustomization,
  PdfQueueItem,
  PlanStatus,
  PlayerAppState,
  PlayerSettings,
  Playlist,
  PlaylistDayStats,
  StudioProfile,
  StudyPlanItem,
  SubtitleCue,
  SubtitleStyle,
  SubtitleTrack,
  ThemeMode,
  VideoChapter,
  VideoFilters,
  VideoItem,
  VideoSourceType,
  WhiteboardPage,
  WhiteboardPaperStyle,
} from '../types/player';
import {
  DEFAULT_AUDIO_EQ,
  DEFAULT_HUB_CUSTOMIZATION,
  DEFAULT_SETTINGS,
  DEFAULT_STUDIO_PROFILE,
  DEFAULT_SUBTITLE_STYLE,
  DEFAULT_VIDEO_FILTERS,
  sanitizeAppState,
} from './storage';
import { readGame, readHonestDay, readSeen } from '../game/read';
import type { GameState } from '../game/types';
import { generateId } from '../utils/format';

export const BACKUP_FORMAT = 'smart-video-player-pro.backup' as const;
export const RAW_RECOVERY_FORMAT = 'smart-video-player-pro.raw-recovery' as const;
export const BACKUP_FORMAT_VERSION = 1 as const;
export const BACKUP_APP_NAME = 'Smart Video Player Pro' as const;
export const MAX_BACKUP_BYTES = 250 * 1024 * 1024;

export type BackupContentsKind = 'full' | 'emergency';
export type HashAlgorithm = 'SHA-256' | 'FNV-1a';

export type BackupErrorCode =
  | 'EMPTY_FILE'
  | 'TOO_LARGE'
  | 'READ_FAILED'
  | 'NOT_JSON'
  | 'NOT_A_BACKUP'
  | 'NEWER_VERSION'
  | 'UNSUPPORTED_VERSION'
  | 'DAMAGED'
  | 'INVALID_STRUCTURE'
  | 'EMPTY_BACKUP';

export const BACKUP_ERROR_MESSAGES: Record<BackupErrorCode, string> = {
  EMPTY_FILE: 'This file is empty. Your library was not changed.',
  TOO_LARGE: 'This file is larger than 250 MB and cannot be opened here. Your library was not changed.',
  READ_FAILED: 'This file could not be read. Try choosing it again. Your library was not changed.',
  NOT_JSON: 'This file is damaged or incomplete. Try another backup. Your library was not changed.',
  NOT_A_BACKUP: 'This is not a Smart Video Player Pro backup. Your library was not changed.',
  NEWER_VERSION:
    'This backup was made by a newer version of the app. Update the app, then try again. Your library was not changed.',
  UNSUPPORTED_VERSION: 'This backup version is not supported. Your library was not changed.',
  DAMAGED:
    'This file was changed or damaged after it was created. Try another backup. Your library was not changed.',
  INVALID_STRUCTURE: 'Some data in this backup is not valid. Your library was not changed.',
  EMPTY_BACKUP: 'This backup has no playlists. Restoring it would empty your library, so it was stopped.',
};

type FieldPolicy = 'include' | 'exclude' | 'transform';

// Compiler-enforced allow-list policies: adding any field to types/player.ts fails type-check until classified.
const isYouTubeListId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{10,80}$/.test(value);

/** What the playlist remembers of the universe: only a star that it has. */
function lastLookOf(raw: { lastSeenStarId?: unknown; lastSeenDone?: unknown }, videos: readonly { id: string }[]) {
  const { lastSeenStarId, lastSeenDone } = raw;
  if (!videos.some((video) => video.id === lastSeenStarId) || !Number.isInteger(lastSeenDone) || Number(lastSeenDone) < 0) return {};
  return { lastSeenStarId: lastSeenStarId as string, lastSeenDone: lastSeenDone as number };
}

export const PLAYLIST_FIELD_POLICY = {
  id: 'include',
  name: 'include',
  description: 'include',
  accentColor: 'include',
  coverThumbnail: 'transform',
  videos: 'transform',
  createdAt: 'include',
  lastWatchedAt: 'include',
  lastVideoId: 'include',
  lastSeenStarId: 'include',
  lastSeenDone: 'include',
  hasPersistentFolder: 'exclude',
  skipIntroSeconds: 'transform',
  skipOutroSeconds: 'transform',
  youtubeList: 'include',
} as const satisfies Record<keyof Playlist, FieldPolicy>;

export const VIDEO_FIELD_POLICY = {
  id: 'include',
  title: 'transform',
  folder: 'transform',
  sourceType: 'include',
  src: 'transform',
  youtubeId: 'include',
  duration: 'transform',
  lastPosition: 'transform',
  completed: 'transform',
  watchTime: 'transform',
  subtitleTracks: 'transform',
  activeSubtitleId: 'include',
  secondarySubtitleId: 'include',
  chapters: 'transform',
  heatmapBuckets: 'transform',
  notesMarkdown: 'include',
  notebookSnapshots: 'transform',
  whiteboardPages: 'transform',
  seen: 'transform',
  earned: 'include',
  addedAt: 'transform',
  fileSize: 'transform',
  isEphemeral: 'exclude',
  hasVaultBlob: 'exclude',
  hasFileHandle: 'exclude',
} as const satisfies Record<keyof VideoItem, FieldPolicy>;

export const BOOKMARK_FIELD_POLICY = {
  id: 'include',
  videoId: 'include',
  playlistId: 'include',
  timestamp: 'transform',
  title: 'transform',
  note: 'transform',
  tag: 'include',
  thumbnail: 'transform',
  createdAt: 'transform',
} as const satisfies Record<keyof Bookmark, FieldPolicy>;

export const PDF_QUEUE_FIELD_POLICY = {
  id: 'include',
  videoId: 'include',
  playlistId: 'include',
  timestamp: 'transform',
  timestampLabel: 'transform',
  label: 'transform',
  note: 'include',
  jpegDataUrl: 'transform',
  width: 'transform',
  height: 'transform',
  createdAt: 'transform',
} as const satisfies Record<keyof PdfQueueItem, FieldPolicy>;

export const FLASHCARD_FIELD_POLICY = {
  id: 'include',
  videoId: 'include',
  playlistId: 'include',
  timestamp: 'transform',
  front: 'transform',
  back: 'transform',
  thumbnail: 'transform',
  status: 'include',
  reviews: 'transform',
  easeFactor: 'transform',
  intervalDays: 'transform',
  repetitions: 'transform',
  dueAt: 'include',
  createdAt: 'transform',
} as const satisfies Record<keyof Flashcard, FieldPolicy>;

export const STUDY_PLAN_FIELD_POLICY = {
  id: 'include',
  date: 'include',
  playlistId: 'include',
  videoId: 'include',
  videoTitle: 'transform',
  playlistName: 'transform',
  status: 'include',
  note: 'include',
} as const satisfies Record<keyof StudyPlanItem, FieldPolicy>;

export const DAILY_STATS_FIELD_POLICY = {
  date: 'include',
  seconds: 'transform',
  videosCompleted: 'transform',
  sessions: 'transform',
  speedSum: 'transform',
  speedSamples: 'transform',
  byPlaylist: 'transform',
  honest: 'transform',
} as const satisfies Record<keyof DailyWatchStats, FieldPolicy>;

export const SETTINGS_FIELD_POLICY = {
  theme: 'include',
  playbackRate: 'transform',
  volume: 'transform',
  muted: 'transform',
  autoPlayNext: 'transform',
  autoCompleteThreshold: 'transform',
  ambientGlow: 'transform',
  showThumbPreview: 'transform',
  youTubeSavesData: 'transform',
  subtitleStyle: 'transform',
  filters: 'transform',
  audioEq: 'transform',
  dailyGoalMinutes: 'transform',
  profile: 'transform',
  hub: 'transform',
} as const satisfies Record<keyof PlayerSettings, FieldPolicy>;

export const PROFILE_FIELD_POLICY = {
  displayName: 'include',
  studyGoal: 'include',
  avatarDataUrl: 'exclude',
  pinEnabled: 'exclude',
  pinCode: 'exclude',
  signedIn: 'exclude',
} as const satisfies Record<keyof StudioProfile, FieldPolicy>;

export interface BackupProfile {
  displayName: string;
  studyGoal: string;
}

export interface BackupSettings extends Omit<PlayerSettings, 'profile'> {
  profile: BackupProfile;
}

export type BackupVideoItem = Omit<VideoItem, 'isEphemeral' | 'hasVaultBlob' | 'hasFileHandle'>;

export interface BackupPlaylist extends Omit<Playlist, 'hasPersistentFolder' | 'videos'> {
  videos: BackupVideoItem[];
}

export interface BackupData {
  playlists: BackupPlaylist[];
  activePlaylistId: string;
  activeVideoId: string;
  bookmarks: Bookmark[];
  pdfQueue: PdfQueueItem[];
  flashcards: Flashcard[];
  dailyStats: Record<string, DailyWatchStats>;
  studyPlan: StudyPlanItem[];
  settings: BackupSettings;
  /** Missing in backups from older versions. */
  game?: GameState;
}

export interface BackupSummary {
  playlists: number;
  lectures: number;
  completedLectures: number;
  startedLectures: number;
  bookmarks: number;
  pdfCaptures: number;
  flashcards: number;
  studyDays: number;
  planItems: number;
  localLectures: number;
  onlineLectures: number;
}

export interface BackupIntegrity {
  algorithm: HashAlgorithm;
  dataHash: string;
}

export interface BackupEnvelope {
  format: typeof BACKUP_FORMAT;
  formatVersion: typeof BACKUP_FORMAT_VERSION;
  createdAt: string;
  app: {
    name: typeof BACKUP_APP_NAME;
    version: string;
  };
  contents: BackupContentsKind;
  summary: BackupSummary;
  integrity: BackupIntegrity;
  data: BackupData;
}

export interface RepairCounts {
  duplicatePlaylistIds: number;
  duplicateLectureIds: number;
  duplicateItemIds: number;
  droppedOrphans: number;
  repairedSelections: number;
  repairedEnums: number;
  repairedSettings: number;
  clearedLinks: number;
  removedImages: number;
  droppedPdfItems: number;
}

export interface ParseSuccess {
  ok: true;
  data: BackupData;
  summary: BackupSummary;
  createdAt: string | null;
  appVersion: string | null;
  contents: BackupContentsKind;
  isLegacy: boolean;
  notes: string[];
  repairs: RepairCounts;
  repairMessages: string[];
}

export interface ParseFailure {
  ok: false;
  code: BackupErrorCode;
  message: string;
  details?: string[];
}

export type ParseBackupResult = ParseSuccess | ParseFailure;

export type CreateBackupResult =
  | { ok: true; text: string; fileName: string; byteSize: number; envelope: BackupEnvelope }
  | { ok: false; message: string; code?: BackupErrorCode };

export interface DeviceMediaInventory {
  blobIds: Set<string>;
  fileHandleIds: Set<string>;
  directoryHandleIds: Set<string>;
}

export interface LocalMediaSummary {
  totalLocal: number;
  readyOnDevice: number;
  mayNeedOneClick: number;
  needVideoFile: number;
}

export type CandidateResult =
  | { ok: true; state: PlayerAppState; localMediaSummary: LocalMediaSummary }
  | { ok: false; code: 'INVALID_STRUCTURE'; message: string };

const VALID_SOURCE_TYPES = new Set<VideoSourceType>(['demo', 'local', 'url', 'youtube']);
const VALID_THEMES = new Set<ThemeMode>(['obsidian', 'alabaster', 'neobrutalism', 'oled']);
const VALID_BOOKMARK_TAGS = new Set<BookmarkTag>(['concept', 'important', 'question', 'review']);
const VALID_PLAN_STATUSES = new Set<PlanStatus>(['scheduled', 'in_progress', 'completed', 'missed']);
const VALID_FLASHCARD_STATUSES = new Set<FlashcardStatus>(['new', 'learning', 'mastered']);
const VALID_ROTATES = new Set([0, 90, 180, 270]);
const VALID_INVERTS = new Set([0, 100]);
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
const HTTP_URL_RE = /^https?:\/\//i;
const DATA_IMAGE_BASE64_RE = /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+$/i;
const DATA_IMAGE_PREFIX_RE = /^data:image\//i;
const PRIVATE_KEYS = new Set(['pinCode', 'pinEnabled', 'signedIn', 'avatarDataUrl']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function safeNonNegNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function safeFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function safeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function isValidImageRef(value: unknown): value is string {
  return typeof value === 'string' && (DATA_IMAGE_BASE64_RE.test(value) || HTTP_URL_RE.test(value));
}

function isExportableImageRef(value: unknown): value is string {
  return typeof value === 'string' && (DATA_IMAGE_PREFIX_RE.test(value) || HTTP_URL_RE.test(value));
}

function isValidDataImageBase64(value: unknown): value is string {
  return typeof value === 'string' && DATA_IMAGE_BASE64_RE.test(value);
}

function clampOrDefault(value: unknown, min: number, max: number, def: number, onRepair: () => void): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max) {
    return value;
  }
  onRepair();
  return def;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function backupFileName(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `smart-video-player-pro-backup_${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}.json`;
}

export function rawRecoveryFileName(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `smart-video-player-pro-raw-recovery_${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}.json`;
}

// 64-bit FNV-1a fallback when Web Crypto SubtleCrypto is unavailable (non-secure origin).
function fnv1a64Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= BigInt(bytes[i]);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

function hasSubtleCrypto(): boolean {
  return (
    typeof crypto !== 'undefined' &&
    Boolean(crypto.subtle) &&
    typeof crypto.subtle.digest === 'function'
  );
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const arr = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < arr.length; i++) {
    hex += arr[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function computeIntegrity(serializedData: string): Promise<BackupIntegrity> {
  if (hasSubtleCrypto()) {
    try {
      const dataHash = await sha256Hex(serializedData);
      return { algorithm: 'SHA-256', dataHash };
    } catch {
      // Fall through to FNV-1a if SubtleCrypto rejects in restricted context
    }
  }
  return { algorithm: 'FNV-1a', dataHash: fnv1a64Hex(serializedData) };
}

export async function fingerprint(data: BackupData): Promise<string> {
  const serialized = JSON.stringify(data);
  const integrity = await computeIntegrity(serialized);
  return `${integrity.algorithm}:${integrity.dataHash}`;
}

function cleanSubtitleTracks(raw: unknown): SubtitleTrack[] {
  if (!Array.isArray(raw)) return [];
  const tracks: SubtitleTrack[] = [];
  for (const t of raw) {
    if (!isPlainObject(t)) continue;
    const id = safeString(t.id);
    if (!id) continue;
    const cues: SubtitleCue[] = [];
    if (Array.isArray(t.cues)) {
      for (const c of t.cues) {
        if (!isPlainObject(c)) continue;
        cues.push({
          id: safeString(c.id),
          start: safeNonNegNumber(c.start, 0),
          end: safeNonNegNumber(c.end, 0),
          text: safeString(c.text),
        });
      }
    }
    tracks.push({
      id,
      label: safeString(t.label),
      lang: safeString(t.lang),
      cues,
    });
  }
  return tracks;
}

function cleanChapters(raw: unknown): VideoChapter[] {
  if (!Array.isArray(raw)) return [];
  const chapters: VideoChapter[] = [];
  for (const ch of raw) {
    if (!isPlainObject(ch)) continue;
    chapters.push({
      id: safeString(ch.id),
      title: safeString(ch.title),
      start: safeNonNegNumber(ch.start, 0),
      end: safeNonNegNumber(ch.end, 0),
    });
  }
  return chapters;
}

function sanitizeExportSettings(raw: Partial<PlayerSettings> | undefined): BackupSettings {
  const s = raw ?? DEFAULT_SETTINGS;
  const rawTheme = s.theme as string | undefined;
  const theme: ThemeMode = VALID_THEMES.has(rawTheme as ThemeMode)
    ? (rawTheme as ThemeMode)
    : DEFAULT_SETTINGS.theme;

  const sub = s.subtitleStyle ?? DEFAULT_SUBTITLE_STYLE;
  const subtitleStyle: SubtitleStyle = {
    fontSize: safeFiniteNumber(sub.fontSize, DEFAULT_SUBTITLE_STYLE.fontSize),
    bgOpacity: safeFiniteNumber(sub.bgOpacity, DEFAULT_SUBTITLE_STYLE.bgOpacity),
    color: safeString(sub.color, DEFAULT_SUBTITLE_STYLE.color),
    bottomOffset: safeFiniteNumber(sub.bottomOffset, DEFAULT_SUBTITLE_STYLE.bottomOffset),
    timeOffset: safeFiniteNumber(sub.timeOffset, DEFAULT_SUBTITLE_STYLE.timeOffset),
  };

  const flt = s.filters ?? DEFAULT_VIDEO_FILTERS;
  const filters: VideoFilters = {
    brightness: safeFiniteNumber(flt.brightness, DEFAULT_VIDEO_FILTERS.brightness),
    contrast: safeFiniteNumber(flt.contrast, DEFAULT_VIDEO_FILTERS.contrast),
    saturate: safeFiniteNumber(flt.saturate, DEFAULT_VIDEO_FILTERS.saturate),
    sepia: safeFiniteNumber(flt.sepia, DEFAULT_VIDEO_FILTERS.sepia),
    invert: VALID_INVERTS.has(flt.invert) ? flt.invert : DEFAULT_VIDEO_FILTERS.invert,
    zoom: safeFiniteNumber(flt.zoom, DEFAULT_VIDEO_FILTERS.zoom),
    rotate: VALID_ROTATES.has(flt.rotate) ? flt.rotate : DEFAULT_VIDEO_FILTERS.rotate,
    flipH: Boolean(flt.flipH),
  };

  const eq = s.audioEq ?? DEFAULT_AUDIO_EQ;
  const rawBands = Array.isArray(eq.bands) && eq.bands.length === 5 ? eq.bands : DEFAULT_AUDIO_EQ.bands;
  const bands: [number, number, number, number, number] = [
    safeFiniteNumber(rawBands[0], 0),
    safeFiniteNumber(rawBands[1], 0),
    safeFiniteNumber(rawBands[2], 0),
    safeFiniteNumber(rawBands[3], 0),
    safeFiniteNumber(rawBands[4], 0),
  ];
  const audioEq: AudioEqSettings = {
    enabled: typeof eq.enabled === 'boolean' ? eq.enabled : DEFAULT_AUDIO_EQ.enabled,
    volumeBoost: safeFiniteNumber(eq.volumeBoost, DEFAULT_AUDIO_EQ.volumeBoost),
    preset: safeString(eq.preset, DEFAULT_AUDIO_EQ.preset),
    bands,
    mono: Boolean(eq.mono),
    silenceSkip: Boolean(eq.silenceSkip),
    silenceThreshold: safeFiniteNumber(eq.silenceThreshold, DEFAULT_AUDIO_EQ.silenceThreshold),
    silenceSpeed: safeFiniteNumber(eq.silenceSpeed, DEFAULT_AUDIO_EQ.silenceSpeed),
  };

  const rawHub = s.hub ?? DEFAULT_HUB_CUSTOMIZATION;
  const hub: HubCustomization = {
    hubBadge: safeString(rawHub.hubBadge, DEFAULT_HUB_CUSTOMIZATION.hubBadge),
    hubTitle: safeString(rawHub.hubTitle, DEFAULT_HUB_CUSTOMIZATION.hubTitle),
    hubSubtitle: safeString(rawHub.hubSubtitle, DEFAULT_HUB_CUSTOMIZATION.hubSubtitle),
    cardDensity: rawHub.cardDensity === 'compact' ? 'compact' : 'comfortable',
    showContinueBanner:
      typeof rawHub.showContinueBanner === 'boolean'
        ? rawHub.showContinueBanner
        : DEFAULT_HUB_CUSTOMIZATION.showContinueBanner,
  };

  const rawProfile = s.profile ?? DEFAULT_STUDIO_PROFILE;
  const profile: BackupProfile = {
    displayName: safeString(rawProfile.displayName, DEFAULT_STUDIO_PROFILE.displayName),
    studyGoal: safeString(rawProfile.studyGoal, DEFAULT_STUDIO_PROFILE.studyGoal),
  };

  return {
    theme,
    playbackRate: safeFiniteNumber(s.playbackRate, DEFAULT_SETTINGS.playbackRate),
    volume: safeFiniteNumber(s.volume, DEFAULT_SETTINGS.volume),
    muted: Boolean(s.muted),
    autoPlayNext: typeof s.autoPlayNext === 'boolean' ? s.autoPlayNext : DEFAULT_SETTINGS.autoPlayNext,
    autoCompleteThreshold: safeFiniteNumber(
      s.autoCompleteThreshold,
      DEFAULT_SETTINGS.autoCompleteThreshold
    ),
    ambientGlow: typeof s.ambientGlow === 'boolean' ? s.ambientGlow : DEFAULT_SETTINGS.ambientGlow,
    showThumbPreview:
      typeof s.showThumbPreview === 'boolean' ? s.showThumbPreview : DEFAULT_SETTINGS.showThumbPreview,
    ...(s.youTubeSavesData === true ? { youTubeSavesData: true } : {}),
    subtitleStyle,
    filters,
    audioEq,
    dailyGoalMinutes: safeFiniteNumber(s.dailyGoalMinutes, DEFAULT_SETTINGS.dailyGoalMinutes),
    profile,
    hub,
  };
}

export function toBackupData(state: Partial<PlayerAppState>): BackupData {
  const rawPlaylists = Array.isArray(state.playlists) ? state.playlists : [];
  const playlists: BackupPlaylist[] = [];

  for (const pl of rawPlaylists) {
    if (!pl || typeof pl !== 'object') continue;
    const rawVideos = Array.isArray(pl.videos) ? pl.videos : [];
    const videos: BackupVideoItem[] = [];

    for (const v of rawVideos) {
      if (!v || typeof v !== 'object') continue;
      const sourceType: VideoSourceType = VALID_SOURCE_TYPES.has(v.sourceType) ? v.sourceType : 'local';
      const title =
        typeof v.title === 'string' && v.title.trim().length > 0 ? v.title : 'Untitled lecture';

      const outVideo: BackupVideoItem = {
        id: safeString(v.id),
        title,
        folder: safeString(v.folder),
        sourceType,
        src: sourceType === 'local' ? '' : safeString(v.src),
        duration: safeNonNegNumber(v.duration, 0),
        lastPosition: safeNonNegNumber(v.lastPosition, 0),
        completed: Boolean(v.completed),
        watchTime: safeNonNegNumber(v.watchTime, 0),
        subtitleTracks: cleanSubtitleTracks(v.subtitleTracks),
        chapters: cleanChapters(v.chapters),
        addedAt: safeString(v.addedAt),
      };

      if (typeof v.youtubeId === 'string' && v.youtubeId.length > 0) {
        outVideo.youtubeId = v.youtubeId;
      }
      if (typeof v.activeSubtitleId === 'string' && v.activeSubtitleId.length > 0) {
        outVideo.activeSubtitleId = v.activeSubtitleId;
      }
      if (typeof v.secondarySubtitleId === 'string' && v.secondarySubtitleId.length > 0) {
        outVideo.secondarySubtitleId = v.secondarySubtitleId;
      }
      if (Array.isArray(v.heatmapBuckets)) {
        outVideo.heatmapBuckets = v.heatmapBuckets.map((n) => safeNonNegNumber(n, 0));
      }
      const seen = readSeen(v.seen);
      if (seen) outVideo.seen = seen;
      if (v.earned === true) outVideo.earned = true;
      if (typeof v.notesMarkdown === 'string') {
        outVideo.notesMarkdown = v.notesMarkdown;
      }
      if (Array.isArray(v.notebookSnapshots)) {
        const snaps = v.notebookSnapshots
          .filter(
            (snap) =>
              snap &&
              typeof snap === 'object' &&
              typeof snap.url === 'string' &&
              DATA_IMAGE_PREFIX_RE.test(snap.url)
          )
          .map((snap) => ({
            id: safeString(snap.id),
            time: safeNonNegNumber(snap.time, 0),
            url: snap.url,
          }));
        if (snaps.length > 0 || v.notebookSnapshots.length === 0) {
          outVideo.notebookSnapshots = snaps;
        }
      }
      if (Array.isArray(v.whiteboardPages)) {
        const cleanPages: WhiteboardPage[] = v.whiteboardPages
          .filter((pg) => pg && typeof pg === 'object' && typeof pg.id === 'string' && Array.isArray(pg.actions))
          .slice(0, 120)
          .map((pg) => ({
            id: pg.id,
            paperStyle:
              pg.paperStyle === 'lined' || pg.paperStyle === 'grid' || pg.paperStyle === 'plain'
                ? pg.paperStyle
                : 'plain',
            actions: pg.actions,
            ...(typeof pg.docText === 'string' && pg.docText.length > 0 ? { docText: pg.docText.slice(0, 20000) } : {}),
            updatedAt: typeof pg.updatedAt === 'string' ? pg.updatedAt : new Date().toISOString(),
          }));
        if (cleanPages.length > 0) {
          outVideo.whiteboardPages = cleanPages;
        }
      }
      if (typeof v.fileSize === 'number' && Number.isFinite(v.fileSize) && v.fileSize >= 0) {
        outVideo.fileSize = v.fileSize;
      }

      videos.push(outVideo);
    }

    const outPl: BackupPlaylist = {
      id: safeString(pl.id),
      name: typeof pl.name === 'string' && pl.name.trim().length > 0 ? pl.name : 'Untitled playlist',
      description: safeString(pl.description),
      accentColor: safeString(pl.accentColor, '#4452ff'),
      videos,
      createdAt: safeString(pl.createdAt),
    };

    if (isExportableImageRef(pl.coverThumbnail)) {
      outPl.coverThumbnail = pl.coverThumbnail;
    }
    if (typeof pl.lastWatchedAt === 'string' && pl.lastWatchedAt.length > 0) {
      outPl.lastWatchedAt = pl.lastWatchedAt;
    }
    if (typeof pl.lastVideoId === 'string' && pl.lastVideoId.length > 0) {
      outPl.lastVideoId = pl.lastVideoId;
    }
    Object.assign(outPl, lastLookOf(pl, pl.videos));
    if (typeof pl.skipIntroSeconds === 'number' && Number.isFinite(pl.skipIntroSeconds) && pl.skipIntroSeconds >= 0) {
      outPl.skipIntroSeconds = pl.skipIntroSeconds;
    }
    if (typeof pl.skipOutroSeconds === 'number' && Number.isFinite(pl.skipOutroSeconds) && pl.skipOutroSeconds >= 0) {
      outPl.skipOutroSeconds = pl.skipOutroSeconds;
    }
    if (isYouTubeListId(pl.youtubeList)) outPl.youtubeList = pl.youtubeList;

    playlists.push(outPl);
  }

  const rawBookmarks = Array.isArray(state.bookmarks) ? state.bookmarks : [];
  const bookmarks: Bookmark[] = [];
  for (const b of rawBookmarks) {
    if (!b || typeof b !== 'object') continue;
    const outB: Bookmark = {
      id: safeString(b.id),
      videoId: safeString(b.videoId),
      playlistId: safeString(b.playlistId),
      timestamp: safeNonNegNumber(b.timestamp, 0),
      title: safeString(b.title),
      note: safeString(b.note),
      tag: VALID_BOOKMARK_TAGS.has(b.tag) ? b.tag : 'concept',
      createdAt: safeString(b.createdAt),
    };
    if (isExportableImageRef(b.thumbnail)) {
      outB.thumbnail = b.thumbnail;
    }
    bookmarks.push(outB);
  }

  const rawPdfQueue = Array.isArray(state.pdfQueue) ? state.pdfQueue : [];
  const pdfQueue: PdfQueueItem[] = [];
  for (const item of rawPdfQueue) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.jpegDataUrl !== 'string' || !DATA_IMAGE_PREFIX_RE.test(item.jpegDataUrl)) continue;
    const outPdf: PdfQueueItem = {
      id: safeString(item.id),
      videoId: safeString(item.videoId),
      playlistId: safeString(item.playlistId),
      timestamp: safeNonNegNumber(item.timestamp, 0),
      timestampLabel: safeString(item.timestampLabel),
      label: safeString(item.label),
      jpegDataUrl: item.jpegDataUrl,
      width: safeNonNegNumber(item.width, 0),
      height: safeNonNegNumber(item.height, 0),
      createdAt: safeString(item.createdAt),
    };
    if (typeof item.note === 'string') {
      outPdf.note = item.note;
    }
    pdfQueue.push(outPdf);
  }

  const rawFlashcards = Array.isArray(state.flashcards) ? state.flashcards : [];
  const flashcards: Flashcard[] = [];
  for (const c of rawFlashcards) {
    if (!c || typeof c !== 'object') continue;
    const outC: Flashcard = {
      id: safeString(c.id),
      videoId: safeString(c.videoId),
      playlistId: safeString(c.playlistId),
      timestamp: safeNonNegNumber(c.timestamp, 0),
      front: safeString(c.front),
      back: safeString(c.back),
      status: VALID_FLASHCARD_STATUSES.has(c.status) ? c.status : 'new',
      reviews: safeNonNegNumber(c.reviews, 0),
      createdAt: safeString(c.createdAt),
    };
    if (isExportableImageRef(c.thumbnail)) {
      outC.thumbnail = c.thumbnail;
    }
    if (typeof c.easeFactor === 'number' && Number.isFinite(c.easeFactor)) {
      outC.easeFactor = c.easeFactor;
    }
    if (typeof c.intervalDays === 'number' && Number.isFinite(c.intervalDays) && c.intervalDays >= 0) {
      outC.intervalDays = c.intervalDays;
    }
    if (typeof c.repetitions === 'number' && Number.isFinite(c.repetitions) && c.repetitions >= 0) {
      outC.repetitions = c.repetitions;
    }
    if (typeof c.dueAt === 'string' && c.dueAt.length > 0) {
      outC.dueAt = c.dueAt;
    }
    flashcards.push(outC);
  }

  const dailyStats: Record<string, DailyWatchStats> = {};
  if (state.dailyStats && typeof state.dailyStats === 'object' && !Array.isArray(state.dailyStats)) {
    for (const [key, val] of Object.entries(state.dailyStats)) {
      if (!DATE_KEY_RE.test(key) || !val || typeof val !== 'object') continue;
      let cleanByPlaylist: Record<string, PlaylistDayStats> | undefined;
      if (val.byPlaylist && typeof val.byPlaylist === 'object' && !Array.isArray(val.byPlaylist)) {
        const mapped: Record<string, PlaylistDayStats> = {};
        for (const [plId, plStat] of Object.entries(val.byPlaylist)) {
          if (!plId || !plStat || typeof plStat !== 'object') continue;
          const sec = safeNonNegNumber(plStat.seconds, 0);
          const comp = safeNonNegNumber(plStat.videosCompleted, 0);
          const sess = safeNonNegNumber(plStat.sessions, 0);
          const spSum = safeNonNegNumber(plStat.speedSum, 0);
          const spSamples = safeNonNegNumber(plStat.speedSamples, 0);
          if (sec > 0 || comp > 0 || sess > 0) {
            mapped[plId] = {
              seconds: sec,
              videosCompleted: comp,
              sessions: sess,
              speedSum: spSum,
              speedSamples: spSamples,
              ...(typeof plStat.focus === 'number' ? { focus: safeNonNegNumber(plStat.focus, 0) } : {}),
            };
          }
        }
        if (Object.keys(mapped).length > 0) cleanByPlaylist = mapped;
      }
      dailyStats[key] = {
        date: typeof val.date === 'string' && DATE_KEY_RE.test(val.date) ? val.date : key,
        seconds: safeNonNegNumber(val.seconds, 0),
        videosCompleted: safeNonNegNumber(val.videosCompleted, 0),
        sessions: safeNonNegNumber(val.sessions, 0),
        speedSum: safeNonNegNumber(val.speedSum, 0),
        speedSamples: safeNonNegNumber(val.speedSamples, 0),
        ...(cleanByPlaylist ? { byPlaylist: cleanByPlaylist } : {}),
        ...withHonest(val.honest),
      };
    }
  }

  const rawPlan = Array.isArray(state.studyPlan) ? state.studyPlan : [];
  const studyPlan: StudyPlanItem[] = [];
  for (const item of rawPlan) {
    if (!item || typeof item !== 'object') continue;
    const outPlan: StudyPlanItem = {
      id: safeString(item.id),
      date: safeString(item.date),
      playlistId: safeString(item.playlistId),
      videoId: safeString(item.videoId),
      videoTitle: safeString(item.videoTitle),
      playlistName: safeString(item.playlistName),
      status: VALID_PLAN_STATUSES.has(item.status) ? item.status : 'scheduled',
    };
    if (typeof item.note === 'string') {
      outPlan.note = item.note;
    }
    studyPlan.push(outPlan);
  }

  return {
    playlists,
    activePlaylistId: safeString(state.activePlaylistId),
    activeVideoId: safeString(state.activeVideoId),
    bookmarks,
    pdfQueue,
    flashcards,
    dailyStats,
    studyPlan,
    settings: sanitizeExportSettings(state.settings),
    ...withGame(state.game),
  };
}

function withHonest(raw: unknown): Pick<DailyWatchStats, 'honest'> {
  const honest = readHonestDay(raw);
  return honest ? { honest } : {};
}
function withGame(raw: unknown): Pick<BackupData, 'game'> {
  const game = readGame(raw);
  return game ? { game } : {};
}

export function summarizeBackup(data: Pick<BackupData, 'playlists' | 'bookmarks' | 'pdfQueue' | 'flashcards' | 'dailyStats' | 'studyPlan'>): BackupSummary {
  let lectures = 0;
  let completedLectures = 0;
  let startedLectures = 0;
  let localLectures = 0;
  let onlineLectures = 0;

  for (const pl of data.playlists) {
    for (const v of pl.videos) {
      lectures += 1;
      if (v.completed) {
        completedLectures += 1;
      } else if (v.lastPosition > 0 || v.watchTime > 0) {
        startedLectures += 1;
      }
      if (v.sourceType === 'local') {
        localLectures += 1;
      } else if (v.sourceType === 'url' || v.sourceType === 'youtube') {
        onlineLectures += 1;
      }
    }
  }

  const studyDays = Object.values(data.dailyStats).filter((d) => d && d.seconds > 0).length;

  return {
    playlists: data.playlists.length,
    lectures,
    completedLectures,
    startedLectures,
    bookmarks: data.bookmarks.length,
    pdfCaptures: data.pdfQueue.length,
    flashcards: data.flashcards.length,
    studyDays,
    planItems: data.studyPlan.length,
    localLectures,
    onlineLectures,
  };
}

export async function createBackupFile(
  state: PlayerAppState,
  options: {
    contents?: BackupContentsKind;
    now?: Date;
    validator?: (text: string) => Promise<ParseBackupResult>;
  } = {}
): Promise<CreateBackupResult> {
  try {
    const now = options.now ?? new Date();
    const contents: BackupContentsKind = options.contents ?? 'full';
    const data = toBackupData(state);
    const summary = summarizeBackup(data);
    const serializedData = JSON.stringify(data);
    const integrity = await computeIntegrity(serializedData);

    const envelope: BackupEnvelope = {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      createdAt: now.toISOString(),
      app: {
        name: BACKUP_APP_NAME,
        version: APP_VERSION,
      },
      contents,
      summary,
      integrity,
      data,
    };

    const text = JSON.stringify(envelope);
    const validate = options.validator ?? parseBackupText;
    const checked = await validate(text);
    if (!checked.ok) {
      return {
        ok: false,
        code: checked.code,
        message: 'The backup could not be created. No file was downloaded. Please try again.',
      };
    }

    const byteSize = new TextEncoder().encode(text).byteLength;
    return {
      ok: true,
      text,
      fileName: backupFileName(now),
      byteSize,
      envelope,
    };
  } catch {
    return {
      ok: false,
      message: 'The backup could not be created. No file was downloaded. Please try again.',
    };
  }
}

function emptyRepairCounts(): RepairCounts {
  return {
    duplicatePlaylistIds: 0,
    duplicateLectureIds: 0,
    duplicateItemIds: 0,
    droppedOrphans: 0,
    repairedSelections: 0,
    repairedEnums: 0,
    repairedSettings: 0,
    clearedLinks: 0,
    removedImages: 0,
    droppedPdfItems: 0,
  };
}

function formatRepairMessages(r: RepairCounts): string[] {
  const out: string[] = [];
  if (r.duplicatePlaylistIds > 0) {
    out.push(
      `${r.duplicatePlaylistIds} playlist${r.duplicatePlaylistIds === 1 ? '' : 's'} had duplicate IDs.`
    );
  }
  if (r.duplicateLectureIds > 0) {
    out.push(
      `${r.duplicateLectureIds} lecture${r.duplicateLectureIds === 1 ? '' : 's'} had duplicate IDs.`
    );
  }
  if (r.duplicateItemIds > 0) {
    out.push(
      `${r.duplicateItemIds} study item${r.duplicateItemIds === 1 ? '' : 's'} had duplicate IDs.`
    );
  }
  if (r.droppedOrphans > 0) {
    out.push(
      `${r.droppedOrphans} item${r.droppedOrphans === 1 ? '' : 's'} pointed to missing playlists or lectures and ${r.droppedOrphans === 1 ? 'was' : 'were'} skipped.`
    );
  }
  if (r.repairedSelections > 0) {
    out.push(`Adjusted ${r.repairedSelections} active selection reference${r.repairedSelections === 1 ? '' : 's'}.`);
  }
  if (r.repairedEnums > 0) {
    out.push(`Normalized ${r.repairedEnums} unknown tag or status value${r.repairedEnums === 1 ? '' : 's'}.`);
  }
  if (r.repairedSettings > 0) {
    out.push(`Reset ${r.repairedSettings} out-of-range setting${r.repairedSettings === 1 ? '' : 's'} to default.`);
  }
  if (r.clearedLinks > 0) {
    out.push(`Cleared ${r.clearedLinks} invalid online link${r.clearedLinks === 1 ? '' : 's'}.`);
  }
  if (r.removedImages > 0) {
    out.push(`Removed ${r.removedImages} invalid image${r.removedImages === 1 ? '' : 's'}.`);
  }
  if (r.droppedPdfItems > 0) {
    out.push(
      `Skipped ${r.droppedPdfItems} PDF capture${r.droppedPdfItems === 1 ? '' : 's'} without a valid image.`
    );
  }
  return out;
}

function isLegacyStateShape(obj: Record<string, unknown>): boolean {
  return (
    Array.isArray(obj.playlists) &&
    Array.isArray(obj.bookmarks) &&
    isPlainObject(obj.dailyStats) &&
    isPlainObject(obj.settings) &&
    typeof obj.settings.theme === 'string' &&
    typeof obj.activePlaylistId === 'string'
  );
}

function validateAndRepairSettings(raw: Record<string, unknown>, repairs: RepairCounts): BackupSettings {
  const bump = () => {
    repairs.repairedSettings += 1;
  };

  let theme: ThemeMode = DEFAULT_SETTINGS.theme;
  if (typeof raw.theme === 'string' && VALID_THEMES.has(raw.theme as ThemeMode)) {
    theme = raw.theme as ThemeMode;
  } else {
    bump();
  }

  const playbackRate = clampOrDefault(raw.playbackRate, 0.25, 4, DEFAULT_SETTINGS.playbackRate, bump);
  const volume = clampOrDefault(raw.volume, 0, 1, DEFAULT_SETTINGS.volume, bump);
  const muted = typeof raw.muted === 'boolean' ? raw.muted : (bump(), DEFAULT_SETTINGS.muted);
  const autoPlayNext =
    typeof raw.autoPlayNext === 'boolean' ? raw.autoPlayNext : (bump(), DEFAULT_SETTINGS.autoPlayNext);
  const autoCompleteThreshold = clampOrDefault(
    raw.autoCompleteThreshold,
    0.85,
    0.99,
    DEFAULT_SETTINGS.autoCompleteThreshold,
    bump
  );
  const ambientGlow =
    typeof raw.ambientGlow === 'boolean' ? raw.ambientGlow : (bump(), DEFAULT_SETTINGS.ambientGlow);
  const showThumbPreview =
    typeof raw.showThumbPreview === 'boolean'
      ? raw.showThumbPreview
      : (bump(), DEFAULT_SETTINGS.showThumbPreview);
  const dailyGoalMinutes = clampOrDefault(
    raw.dailyGoalMinutes,
    5,
    1440,
    DEFAULT_SETTINGS.dailyGoalMinutes,
    bump
  );

  // subtitleStyle
  let subtitleStyle: SubtitleStyle;
  if (isPlainObject(raw.subtitleStyle)) {
    const s = raw.subtitleStyle;
    subtitleStyle = {
      fontSize: clampOrDefault(s.fontSize, 12, 48, DEFAULT_SUBTITLE_STYLE.fontSize, bump),
      bgOpacity: clampOrDefault(s.bgOpacity, 0, 1, DEFAULT_SUBTITLE_STYLE.bgOpacity, bump),
      color:
        typeof s.color === 'string' && s.color.trim().length > 0
          ? s.color
          : (bump(), DEFAULT_SUBTITLE_STYLE.color),
      bottomOffset: clampOrDefault(s.bottomOffset, 0, 240, DEFAULT_SUBTITLE_STYLE.bottomOffset, bump),
      timeOffset: clampOrDefault(s.timeOffset, -10, 10, DEFAULT_SUBTITLE_STYLE.timeOffset, bump),
    };
  } else {
    bump();
    subtitleStyle = { ...DEFAULT_SUBTITLE_STYLE };
  }

  // filters
  let filters: VideoFilters;
  if (isPlainObject(raw.filters)) {
    const f = raw.filters;
    const invert =
      typeof f.invert === 'number' && VALID_INVERTS.has(f.invert)
        ? (f.invert as 0 | 100)
        : (bump(), DEFAULT_VIDEO_FILTERS.invert);
    const rotate =
      typeof f.rotate === 'number' && VALID_ROTATES.has(f.rotate)
        ? (f.rotate as 0 | 90 | 180 | 270)
        : (bump(), DEFAULT_VIDEO_FILTERS.rotate);
    filters = {
      brightness: clampOrDefault(f.brightness, 50, 180, DEFAULT_VIDEO_FILTERS.brightness, bump),
      contrast: clampOrDefault(f.contrast, 50, 180, DEFAULT_VIDEO_FILTERS.contrast, bump),
      saturate: clampOrDefault(f.saturate, 0, 200, DEFAULT_VIDEO_FILTERS.saturate, bump),
      sepia: clampOrDefault(f.sepia, 0, 100, DEFAULT_VIDEO_FILTERS.sepia, bump),
      invert,
      zoom: clampOrDefault(f.zoom, 100, 200, DEFAULT_VIDEO_FILTERS.zoom, bump),
      rotate,
      flipH: typeof f.flipH === 'boolean' ? f.flipH : (bump(), DEFAULT_VIDEO_FILTERS.flipH),
    };
  } else {
    bump();
    filters = { ...DEFAULT_VIDEO_FILTERS };
  }

  // audioEq
  let audioEq: AudioEqSettings;
  if (isPlainObject(raw.audioEq)) {
    const a = raw.audioEq;
    let bands: [number, number, number, number, number] = [...DEFAULT_AUDIO_EQ.bands];
    if (Array.isArray(a.bands) && a.bands.length === 5) {
      bands = [
        clampOrDefault(a.bands[0], -12, 12, 0, bump),
        clampOrDefault(a.bands[1], -12, 12, 0, bump),
        clampOrDefault(a.bands[2], -12, 12, 0, bump),
        clampOrDefault(a.bands[3], -12, 12, 0, bump),
        clampOrDefault(a.bands[4], -12, 12, 0, bump),
      ];
    } else {
      bump();
    }
    audioEq = {
      enabled: typeof a.enabled === 'boolean' ? a.enabled : (bump(), DEFAULT_AUDIO_EQ.enabled),
      volumeBoost: clampOrDefault(a.volumeBoost, 100, 300, DEFAULT_AUDIO_EQ.volumeBoost, bump),
      preset: typeof a.preset === 'string' ? a.preset : (bump(), DEFAULT_AUDIO_EQ.preset),
      bands,
      mono: typeof a.mono === 'boolean' ? a.mono : (bump(), DEFAULT_AUDIO_EQ.mono),
      silenceSkip: typeof a.silenceSkip === 'boolean' ? a.silenceSkip : (bump(), DEFAULT_AUDIO_EQ.silenceSkip),
      silenceThreshold: clampOrDefault(
        a.silenceThreshold,
        0.005,
        0.08,
        DEFAULT_AUDIO_EQ.silenceThreshold,
        bump
      ),
      silenceSpeed: clampOrDefault(a.silenceSpeed, 1.5, 3.5, DEFAULT_AUDIO_EQ.silenceSpeed, bump),
    };
  } else {
    bump();
    audioEq = { ...DEFAULT_AUDIO_EQ, bands: [...DEFAULT_AUDIO_EQ.bands] };
  }

  // hub
  let hub: HubCustomization;
  if (isPlainObject(raw.hub)) {
    const h = raw.hub;
    hub = {
      hubBadge:
        typeof h.hubBadge === 'string' ? h.hubBadge : (bump(), DEFAULT_HUB_CUSTOMIZATION.hubBadge),
      hubTitle:
        typeof h.hubTitle === 'string' ? h.hubTitle : (bump(), DEFAULT_HUB_CUSTOMIZATION.hubTitle),
      hubSubtitle:
        typeof h.hubSubtitle === 'string' ? h.hubSubtitle : (bump(), DEFAULT_HUB_CUSTOMIZATION.hubSubtitle),
      cardDensity:
        h.cardDensity === 'comfortable' || h.cardDensity === 'compact'
          ? h.cardDensity
          : (bump(), DEFAULT_HUB_CUSTOMIZATION.cardDensity),
      showContinueBanner:
        typeof h.showContinueBanner === 'boolean'
          ? h.showContinueBanner
          : (bump(), DEFAULT_HUB_CUSTOMIZATION.showContinueBanner),
    };
  } else {
    bump();
    hub = { ...DEFAULT_HUB_CUSTOMIZATION };
  }

  // profile (only displayName & studyGoal)
  let profile: BackupProfile;
  if (isPlainObject(raw.profile)) {
    const p = raw.profile;
    profile = {
      displayName:
        typeof p.displayName === 'string'
          ? p.displayName
          : (bump(), DEFAULT_STUDIO_PROFILE.displayName),
      studyGoal:
        typeof p.studyGoal === 'string' ? p.studyGoal : (bump(), DEFAULT_STUDIO_PROFILE.studyGoal),
    };
  } else {
    bump();
    profile = {
      displayName: DEFAULT_STUDIO_PROFILE.displayName,
      studyGoal: DEFAULT_STUDIO_PROFILE.studyGoal,
    };
  }

  return {
    theme,
    playbackRate,
    volume,
    muted,
    autoPlayNext,
    autoCompleteThreshold,
    ambientGlow,
    showThumbPreview,
    ...(raw.youTubeSavesData === true ? { youTubeSavesData: true } : {}),
    subtitleStyle,
    filters,
    audioEq,
    dailyGoalMinutes,
    profile,
    hub,
  };
}

function validateAndRepairData(
  rawData: unknown
): { ok: true; data: BackupData; repairs: RepairCounts } | { ok: false; code: BackupErrorCode; details?: string[] } {
  if (!isPlainObject(rawData)) {
    return { ok: false, code: 'INVALID_STRUCTURE', details: ['data'] };
  }

  const issues: string[] = [];
  if (!Array.isArray(rawData.playlists)) issues.push('playlists');
  if (!Array.isArray(rawData.bookmarks)) issues.push('bookmarks');
  if (!Array.isArray(rawData.pdfQueue)) issues.push('pdfQueue');
  if (!Array.isArray(rawData.flashcards)) issues.push('flashcards');
  if (!Array.isArray(rawData.studyPlan)) issues.push('studyPlan');
  if (!isPlainObject(rawData.dailyStats)) issues.push('dailyStats');
  if (!isPlainObject(rawData.settings)) issues.push('settings');

  if (issues.length > 0) {
    return { ok: false, code: 'INVALID_STRUCTURE', details: issues.slice(0, 5) };
  }

  const rawPlaylists = rawData.playlists as unknown[];
  const rawBookmarks = rawData.bookmarks as unknown[];
  const rawPdfQueue = rawData.pdfQueue as unknown[];
  const rawFlashcards = rawData.flashcards as unknown[];
  const rawStudyPlan = rawData.studyPlan as unknown[];
  const rawDailyStats = rawData.dailyStats as Record<string, unknown>;
  const rawSettings = rawData.settings as Record<string, unknown>;

  // First pass: strict structural checks that must reject the file
  for (let i = 0; i < rawPlaylists.length; i++) {
    const pl = rawPlaylists[i];
    if (!isPlainObject(pl)) {
      issues.push(`playlists[${i}]`);
      continue;
    }
    if (typeof pl.id !== 'string' || pl.id.trim().length === 0) issues.push(`playlists[${i}].id`);
    if (typeof pl.name !== 'string' || pl.name.trim().length === 0) issues.push(`playlists[${i}].name`);
    if (!Array.isArray(pl.videos)) {
      issues.push(`playlists[${i}].videos`);
      continue;
    }
    for (let j = 0; j < pl.videos.length; j++) {
      const v = pl.videos[j];
      if (!isPlainObject(v)) {
        issues.push(`playlists[${i}].videos[${j}]`);
        continue;
      }
      if (typeof v.id !== 'string' || v.id.trim().length === 0) {
        issues.push(`playlists[${i}].videos[${j}].id`);
      }
      if (typeof v.title !== 'string' || v.title.trim().length === 0) {
        issues.push(`playlists[${i}].videos[${j}].title`);
      }
      if (typeof v.sourceType !== 'string' || !VALID_SOURCE_TYPES.has(v.sourceType as VideoSourceType)) {
        issues.push(`playlists[${i}].videos[${j}].sourceType`);
      }
      if (typeof v.completed !== 'boolean') {
        issues.push(`playlists[${i}].videos[${j}].completed`);
      }
      if (typeof v.duration !== 'number' || !Number.isFinite(v.duration) || v.duration < 0) {
        issues.push(`playlists[${i}].videos[${j}].duration`);
      }
      if (typeof v.lastPosition !== 'number' || !Number.isFinite(v.lastPosition) || v.lastPosition < 0) {
        issues.push(`playlists[${i}].videos[${j}].lastPosition`);
      }
      if (typeof v.watchTime !== 'number' || !Number.isFinite(v.watchTime) || v.watchTime < 0) {
        issues.push(`playlists[${i}].videos[${j}].watchTime`);
      }
    }
  }

  for (const [key, val] of Object.entries(rawDailyStats)) {
    if (!DATE_KEY_RE.test(key)) {
      issues.push(`dailyStats.${key}`);
      continue;
    }
    if (!isPlainObject(val)) {
      issues.push(`dailyStats.${key}`);
      continue;
    }
    const numericFields = ['seconds', 'videosCompleted', 'sessions', 'speedSum', 'speedSamples'] as const;
    for (const f of numericFields) {
      const n = val[f];
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) {
        issues.push(`dailyStats.${key}.${f}`);
      }
    }
    if (val.byPlaylist !== undefined) {
      if (!isPlainObject(val.byPlaylist)) {
        issues.push(`dailyStats.${key}.byPlaylist`);
      } else {
        for (const [plId, plVal] of Object.entries(val.byPlaylist)) {
          if (!isPlainObject(plVal)) {
            issues.push(`dailyStats.${key}.byPlaylist.${plId}`);
            continue;
          }
          for (const f of numericFields) {
            const n = plVal[f];
            if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) {
              issues.push(`dailyStats.${key}.byPlaylist.${plId}.${f}`);
            }
          }
        }
      }
    }
  }

  if (issues.length > 0) {
    return { ok: false, code: 'INVALID_STRUCTURE', details: issues.slice(0, 5) };
  }

  if (rawPlaylists.length === 0) {
    return { ok: false, code: 'EMPTY_BACKUP' };
  }

  // Second pass: build clean BackupData and apply allowed repairs
  const repairs = emptyRepairCounts();
  const seenPlaylistIds = new Set<string>();
  const seenVideoIds = new Set<string>();
  const playlists: BackupPlaylist[] = [];

  for (const plObj of rawPlaylists as Record<string, unknown>[]) {
    let plId = plObj.id as string;
    if (seenPlaylistIds.has(plId)) {
      repairs.duplicatePlaylistIds += 1;
      do {
        plId = generateId('pl');
      } while (seenPlaylistIds.has(plId));
    }
    seenPlaylistIds.add(plId);

    const videos: BackupVideoItem[] = [];
    for (const vObj of plObj.videos as Record<string, unknown>[]) {
      let vId = vObj.id as string;
      if (seenVideoIds.has(vId)) {
        repairs.duplicateLectureIds += 1;
        do {
          vId = generateId('vid');
        } while (seenVideoIds.has(vId));
      }
      seenVideoIds.add(vId);

      const sourceType = vObj.sourceType as VideoSourceType;
      let src = '';
      if (sourceType === 'local') {
        src = '';
      } else if (sourceType === 'url') {
        if (typeof vObj.src === 'string' && HTTP_URL_RE.test(vObj.src)) {
          src = vObj.src;
        } else {
          if (typeof vObj.src === 'string' && vObj.src.length > 0) {
            repairs.clearedLinks += 1;
          } else if (typeof vObj.src !== 'string') {
            repairs.clearedLinks += 1;
          }
          src = '';
        }
      } else {
        src = safeString(vObj.src);
      }

      let youtubeId: string | undefined;
      if (vObj.youtubeId !== undefined) {
        if (typeof vObj.youtubeId === 'string' && YOUTUBE_ID_RE.test(vObj.youtubeId)) {
          youtubeId = vObj.youtubeId;
        } else if (vObj.youtubeId !== '') {
          repairs.clearedLinks += 1;
        }
      }

      const outVideo: BackupVideoItem = {
        id: vId,
        title: vObj.title as string,
        folder: safeString(vObj.folder),
        sourceType,
        src,
        duration: vObj.duration as number,
        lastPosition: vObj.lastPosition as number,
        completed: vObj.completed as boolean,
        watchTime: vObj.watchTime as number,
        subtitleTracks: cleanSubtitleTracks(vObj.subtitleTracks),
        chapters: cleanChapters(vObj.chapters),
        addedAt: safeString(vObj.addedAt),
      };

      if (youtubeId) outVideo.youtubeId = youtubeId;
      if (typeof vObj.activeSubtitleId === 'string' && vObj.activeSubtitleId.length > 0) {
        outVideo.activeSubtitleId = vObj.activeSubtitleId;
      }
      if (typeof vObj.secondarySubtitleId === 'string' && vObj.secondarySubtitleId.length > 0) {
        outVideo.secondarySubtitleId = vObj.secondarySubtitleId;
      }
      if (Array.isArray(vObj.heatmapBuckets)) {
        outVideo.heatmapBuckets = vObj.heatmapBuckets.map((n) => safeNonNegNumber(n, 0));
      }
      const seen = readSeen(vObj.seen);
      if (seen) outVideo.seen = seen;
      if (vObj.earned === true) outVideo.earned = true;
      if (typeof vObj.notesMarkdown === 'string') {
        outVideo.notesMarkdown = vObj.notesMarkdown;
      }
      if (Array.isArray(vObj.notebookSnapshots)) {
        const snaps: { id: string; time: number; url: string }[] = [];
        for (const snap of vObj.notebookSnapshots) {
          if (!isPlainObject(snap)) {
            repairs.removedImages += 1;
            continue;
          }
          if (!isValidDataImageBase64(snap.url)) {
            repairs.removedImages += 1;
            continue;
          }
          snaps.push({
            id: safeString(snap.id) || generateId('snap'),
            time: safeNonNegNumber(snap.time, 0),
            url: snap.url,
          });
        }
        outVideo.notebookSnapshots = snaps;
      }
      if (Array.isArray(vObj.whiteboardPages)) {
        const pages: WhiteboardPage[] = [];
        for (const rawPg of vObj.whiteboardPages.slice(0, 120)) {
          if (!isPlainObject(rawPg) || typeof rawPg.id !== 'string' || !Array.isArray(rawPg.actions)) continue;
          const paperStyle: WhiteboardPaperStyle =
            rawPg.paperStyle === 'lined' || rawPg.paperStyle === 'grid' || rawPg.paperStyle === 'plain'
              ? rawPg.paperStyle
              : 'plain';
          pages.push({
            id: rawPg.id,
            paperStyle,
            actions: rawPg.actions.filter((a) => isPlainObject(a)) as unknown as WhiteboardPage['actions'],
            ...(typeof rawPg.docText === 'string' && rawPg.docText.length > 0
              ? { docText: rawPg.docText.slice(0, 20000) }
              : {}),
            updatedAt: typeof rawPg.updatedAt === 'string' ? rawPg.updatedAt : new Date().toISOString(),
          });
        }
        if (pages.length > 0) {
          outVideo.whiteboardPages = pages;
        }
      }
      if (typeof vObj.fileSize === 'number' && Number.isFinite(vObj.fileSize) && vObj.fileSize >= 0) {
        outVideo.fileSize = vObj.fileSize;
      }

      videos.push(outVideo);
    }

    const plVideoIds = new Set(videos.map((v) => v.id));
    let lastVideoId: string | undefined;
    if (typeof plObj.lastVideoId === 'string' && plObj.lastVideoId.length > 0) {
      if (plVideoIds.has(plObj.lastVideoId)) {
        lastVideoId = plObj.lastVideoId;
      } else {
        repairs.repairedSelections += 1;
        lastVideoId = videos[0]?.id;
      }
    }

    let coverThumbnail: string | undefined;
    if (plObj.coverThumbnail !== undefined) {
      if (isValidImageRef(plObj.coverThumbnail)) {
        coverThumbnail = plObj.coverThumbnail;
      } else {
        repairs.removedImages += 1;
      }
    }

    const outPl: BackupPlaylist = {
      id: plId,
      name: plObj.name as string,
      description: safeString(plObj.description),
      accentColor: safeString(plObj.accentColor, '#4452ff'),
      videos,
      createdAt: safeString(plObj.createdAt),
    };
    if (coverThumbnail) outPl.coverThumbnail = coverThumbnail;
    if (typeof plObj.lastWatchedAt === 'string' && plObj.lastWatchedAt.length > 0) {
      outPl.lastWatchedAt = plObj.lastWatchedAt;
    }
    if (lastVideoId) outPl.lastVideoId = lastVideoId;
    Object.assign(outPl, lastLookOf(plObj, videos));
    if (typeof plObj.skipIntroSeconds === 'number' && Number.isFinite(plObj.skipIntroSeconds) && plObj.skipIntroSeconds >= 0) {
      outPl.skipIntroSeconds = plObj.skipIntroSeconds;
    }
    if (typeof plObj.skipOutroSeconds === 'number' && Number.isFinite(plObj.skipOutroSeconds) && plObj.skipOutroSeconds >= 0) {
      outPl.skipOutroSeconds = plObj.skipOutroSeconds;
    }
    if (isYouTubeListId(plObj.youtubeList)) outPl.youtubeList = plObj.youtubeList;

    playlists.push(outPl);
  }

  // Active selection repair
  let activePlaylistId = typeof rawData.activePlaylistId === 'string' ? rawData.activePlaylistId : '';
  if (!activePlaylistId || !seenPlaylistIds.has(activePlaylistId)) {
    if (activePlaylistId || playlists.length > 0) {
      if (activePlaylistId !== (playlists[0]?.id ?? '')) {
        repairs.repairedSelections += 1;
      }
    }
    activePlaylistId = playlists[0]?.id ?? '';
  }
  const activePl = playlists.find((p) => p.id === activePlaylistId) ?? playlists[0];
  let activeVideoId = typeof rawData.activeVideoId === 'string' ? rawData.activeVideoId : '';
  const activePlHasVideo = Boolean(activePl && activePl.videos.some((v) => v.id === activeVideoId));
  if (!activePlHasVideo) {
    const fallbackVid = activePl?.videos[0]?.id ?? '';
    if (activeVideoId !== fallbackVid) {
      repairs.repairedSelections += 1;
    }
    activeVideoId = fallbackVid;
  }

  // Bookmarks
  const seenBookmarkIds = new Set<string>();
  const bookmarks: Bookmark[] = [];
  for (const rawB of rawBookmarks) {
    if (!isPlainObject(rawB)) {
      repairs.droppedOrphans += 1;
      continue;
    }
    const plId = safeString(rawB.playlistId);
    const vId = safeString(rawB.videoId);
    if (!seenPlaylistIds.has(plId) || !seenVideoIds.has(vId)) {
      repairs.droppedOrphans += 1;
      continue;
    }
    let id = typeof rawB.id === 'string' && rawB.id.trim().length > 0 ? rawB.id : '';
    if (!id || seenBookmarkIds.has(id)) {
      repairs.duplicateItemIds += 1;
      do {
        id = generateId('bm');
      } while (seenBookmarkIds.has(id));
    }
    seenBookmarkIds.add(id);

    let tag: BookmarkTag = 'concept';
    if (typeof rawB.tag === 'string' && VALID_BOOKMARK_TAGS.has(rawB.tag as BookmarkTag)) {
      tag = rawB.tag as BookmarkTag;
    } else {
      repairs.repairedEnums += 1;
    }

    let thumbnail: string | undefined;
    if (rawB.thumbnail !== undefined) {
      if (isValidImageRef(rawB.thumbnail)) {
        thumbnail = rawB.thumbnail;
      } else {
        repairs.removedImages += 1;
      }
    }

    const outB: Bookmark = {
      id,
      videoId: vId,
      playlistId: plId,
      timestamp: safeNonNegNumber(rawB.timestamp, 0),
      title: safeString(rawB.title),
      note: safeString(rawB.note),
      tag,
      createdAt: safeString(rawB.createdAt),
    };
    if (thumbnail) outB.thumbnail = thumbnail;
    bookmarks.push(outB);
  }

  // PDF Queue
  const seenPdfIds = new Set<string>();
  const pdfQueue: PdfQueueItem[] = [];
  for (const rawQ of rawPdfQueue) {
    if (!isPlainObject(rawQ)) {
      repairs.droppedOrphans += 1;
      continue;
    }
    const plId = safeString(rawQ.playlistId);
    const vId = safeString(rawQ.videoId);
    if (!seenPlaylistIds.has(plId) || !seenVideoIds.has(vId)) {
      repairs.droppedOrphans += 1;
      continue;
    }
    if (!isValidDataImageBase64(rawQ.jpegDataUrl)) {
      repairs.droppedPdfItems += 1;
      continue;
    }
    let id = typeof rawQ.id === 'string' && rawQ.id.trim().length > 0 ? rawQ.id : '';
    if (!id || seenPdfIds.has(id)) {
      repairs.duplicateItemIds += 1;
      do {
        id = generateId('pdf');
      } while (seenPdfIds.has(id));
    }
    seenPdfIds.add(id);

    const outQ: PdfQueueItem = {
      id,
      videoId: vId,
      playlistId: plId,
      timestamp: safeNonNegNumber(rawQ.timestamp, 0),
      timestampLabel: safeString(rawQ.timestampLabel),
      label: safeString(rawQ.label),
      jpegDataUrl: rawQ.jpegDataUrl,
      width: safeNonNegNumber(rawQ.width, 0),
      height: safeNonNegNumber(rawQ.height, 0),
      createdAt: safeString(rawQ.createdAt),
    };
    if (typeof rawQ.note === 'string') outQ.note = rawQ.note;
    pdfQueue.push(outQ);
  }

  // Flashcards
  const seenCardIds = new Set<string>();
  const flashcards: Flashcard[] = [];
  for (const rawC of rawFlashcards) {
    if (!isPlainObject(rawC)) {
      repairs.droppedOrphans += 1;
      continue;
    }
    const plId = safeString(rawC.playlistId);
    const vId = safeString(rawC.videoId);
    if (!seenPlaylistIds.has(plId) || !seenVideoIds.has(vId)) {
      repairs.droppedOrphans += 1;
      continue;
    }
    let id = typeof rawC.id === 'string' && rawC.id.trim().length > 0 ? rawC.id : '';
    if (!id || seenCardIds.has(id)) {
      repairs.duplicateItemIds += 1;
      do {
        id = generateId('card');
      } while (seenCardIds.has(id));
    }
    seenCardIds.add(id);

    let status: FlashcardStatus = 'new';
    if (typeof rawC.status === 'string' && VALID_FLASHCARD_STATUSES.has(rawC.status as FlashcardStatus)) {
      status = rawC.status as FlashcardStatus;
    } else {
      repairs.repairedEnums += 1;
    }

    let thumbnail: string | undefined;
    if (rawC.thumbnail !== undefined) {
      if (isValidImageRef(rawC.thumbnail)) {
        thumbnail = rawC.thumbnail;
      } else {
        repairs.removedImages += 1;
      }
    }

    const outC: Flashcard = {
      id,
      videoId: vId,
      playlistId: plId,
      timestamp: safeNonNegNumber(rawC.timestamp, 0),
      front: safeString(rawC.front),
      back: safeString(rawC.back),
      status,
      reviews: safeNonNegNumber(rawC.reviews, 0),
      createdAt: safeString(rawC.createdAt),
    };
    if (thumbnail) outC.thumbnail = thumbnail;
    if (typeof rawC.easeFactor === 'number' && Number.isFinite(rawC.easeFactor)) {
      outC.easeFactor = rawC.easeFactor;
    }
    if (typeof rawC.intervalDays === 'number' && Number.isFinite(rawC.intervalDays) && rawC.intervalDays >= 0) {
      outC.intervalDays = rawC.intervalDays;
    }
    if (typeof rawC.repetitions === 'number' && Number.isFinite(rawC.repetitions) && rawC.repetitions >= 0) {
      outC.repetitions = rawC.repetitions;
    }
    if (typeof rawC.dueAt === 'string' && rawC.dueAt.length > 0) {
      outC.dueAt = rawC.dueAt;
    }
    flashcards.push(outC);
  }

  // Study Plan
  const seenPlanIds = new Set<string>();
  const studyPlan: StudyPlanItem[] = [];
  for (const rawP of rawStudyPlan) {
    if (!isPlainObject(rawP)) {
      repairs.droppedOrphans += 1;
      continue;
    }
    const plId = safeString(rawP.playlistId);
    const vId = safeString(rawP.videoId);
    if (!seenPlaylistIds.has(plId) || !seenVideoIds.has(vId)) {
      repairs.droppedOrphans += 1;
      continue;
    }
    let id = typeof rawP.id === 'string' && rawP.id.trim().length > 0 ? rawP.id : '';
    if (!id || seenPlanIds.has(id)) {
      repairs.duplicateItemIds += 1;
      do {
        id = generateId('plan');
      } while (seenPlanIds.has(id));
    }
    seenPlanIds.add(id);

    let status: PlanStatus = 'scheduled';
    if (typeof rawP.status === 'string' && VALID_PLAN_STATUSES.has(rawP.status as PlanStatus)) {
      status = rawP.status as PlanStatus;
    } else {
      repairs.repairedEnums += 1;
    }

    const outP: StudyPlanItem = {
      id,
      date: safeString(rawP.date),
      playlistId: plId,
      videoId: vId,
      videoTitle: safeString(rawP.videoTitle),
      playlistName: safeString(rawP.playlistName),
      status,
    };
    if (typeof rawP.note === 'string') outP.note = rawP.note;
    studyPlan.push(outP);
  }

  // Daily stats (already strictly checked in pass 1)
  const dailyStats: Record<string, DailyWatchStats> = {};
  for (const [key, rawVal] of Object.entries(rawDailyStats)) {
    const val = rawVal as Record<string, unknown>;
    let cleanByPlaylist: Record<string, PlaylistDayStats> | undefined;
    if (isPlainObject(val.byPlaylist)) {
      const mapped: Record<string, PlaylistDayStats> = {};
      for (const [plId, rawPlVal] of Object.entries(val.byPlaylist)) {
        if (!seenPlaylistIds.has(plId) || !isPlainObject(rawPlVal)) continue;
        mapped[plId] = {
          seconds: rawPlVal.seconds as number,
          videosCompleted: rawPlVal.videosCompleted as number,
          sessions: rawPlVal.sessions as number,
          speedSum: rawPlVal.speedSum as number,
          speedSamples: rawPlVal.speedSamples as number,
          ...(typeof rawPlVal.focus === 'number' ? { focus: safeNonNegNumber(rawPlVal.focus, 0) } : {}),
        };
      }
      if (Object.keys(mapped).length > 0) cleanByPlaylist = mapped;
    }
    dailyStats[key] = {
      date: typeof val.date === 'string' && DATE_KEY_RE.test(val.date) ? val.date : key,
      seconds: val.seconds as number,
      videosCompleted: val.videosCompleted as number,
      sessions: val.sessions as number,
      speedSum: val.speedSum as number,
      speedSamples: val.speedSamples as number,
      ...(cleanByPlaylist ? { byPlaylist: cleanByPlaylist } : {}),
      ...withHonest(val.honest),
    };
  }

  const settings = validateAndRepairSettings(rawSettings, repairs);

  return {
    ok: true,
    data: {
      playlists,
      activePlaylistId,
      activeVideoId,
      bookmarks,
      pdfQueue,
      flashcards,
      dailyStats,
      studyPlan,
      settings,
      ...withGame(rawData.game),
    },
    repairs,
  };
}

function fail(code: BackupErrorCode, details?: string[]): ParseFailure {
  return {
    ok: false,
    code,
    message: BACKUP_ERROR_MESSAGES[code],
    ...(details && details.length > 0 ? { details } : {}),
  };
}

export async function parseBackupText(
  rawText: string,
  options: { byteSize?: number } = {}
): Promise<ParseBackupResult> {
  // Step 1: non-empty
  if (typeof rawText !== 'string' || rawText.length === 0) {
    return fail('EMPTY_FILE');
  }

  // Step 2: <= 250 MB
  const size = options.byteSize ?? rawText.length;
  if (size > MAX_BACKUP_BYTES) {
    return fail('TOO_LARGE');
  }

  // Step 3: strip BOM
  const cleanText = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  if (cleanText.trim().length === 0) {
    return fail('EMPTY_FILE');
  }

  // Step 4: JSON.parse
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanText);
  } catch {
    return fail('NOT_JSON');
  }

  // Step 5: top-level object & format recognition
  if (!isPlainObject(parsed)) {
    return fail('NOT_A_BACKUP');
  }

  const notes: string[] = [];

  if (parsed.format === BACKUP_FORMAT) {
    // Step 6: formatVersion
    const fv = parsed.formatVersion;
    if (typeof fv !== 'number' || !Number.isInteger(fv)) {
      return fail('UNSUPPORTED_VERSION');
    }
    if (fv > BACKUP_FORMAT_VERSION) {
      return fail('NEWER_VERSION');
    }
    if (fv !== BACKUP_FORMAT_VERSION) {
      return fail('UNSUPPORTED_VERSION');
    }

    // Step 7: checksum
    if (!isPlainObject(parsed.integrity) || !isPlainObject(parsed.data)) {
      return fail('DAMAGED');
    }
    const algo = parsed.integrity.algorithm;
    const expectedHash = parsed.integrity.dataHash;
    if (typeof expectedHash !== 'string' || expectedHash.length === 0) {
      return fail('DAMAGED');
    }

    const serializedData = JSON.stringify(parsed.data);
    if (algo === 'SHA-256') {
      if (hasSubtleCrypto()) {
        try {
          const actualHash = await sha256Hex(serializedData);
          if (actualHash !== expectedHash) {
            return fail('DAMAGED');
          }
        } catch {
          notes.push('This file could not be checked for damage.');
        }
      } else {
        notes.push('This file could not be checked for damage.');
      }
    } else if (algo === 'FNV-1a') {
      const actualHash = fnv1a64Hex(serializedData);
      if (actualHash !== expectedHash) {
        return fail('DAMAGED');
      }
    } else {
      return fail('DAMAGED');
    }

    // Steps 8 & 9: structure validation + non-empty playlists
    const validated = validateAndRepairData(parsed.data);
    if (!validated.ok) {
      return fail(validated.code, validated.details);
    }

    const contents: BackupContentsKind = parsed.contents === 'emergency' ? 'emergency' : 'full';
    if (contents === 'emergency') {
      notes.push('This is an emergency backup. Images and PDF captures may be missing.');
    }

    const createdAt = typeof parsed.createdAt === 'string' ? parsed.createdAt : null;
    const appVersion =
      isPlainObject(parsed.app) && typeof parsed.app.version === 'string' ? parsed.app.version : null;

    return {
      ok: true,
      data: validated.data,
      summary: summarizeBackup(validated.data),
      createdAt,
      appVersion,
      contents,
      isLegacy: false,
      notes,
      repairs: validated.repairs,
      repairMessages: formatRepairMessages(validated.repairs),
    };
  }

  // Raw recovery format (Section 5.4 & 9.3)
  if (parsed.format === RAW_RECOVERY_FORMAT) {
    if (!isPlainObject(parsed.state) || !isLegacyStateShape(parsed.state)) {
      return fail('NOT_A_BACKUP');
    }
    const stripped = toBackupData(parsed.state as Partial<PlayerAppState>);
    const validated = validateAndRepairData(stripped);
    if (!validated.ok) {
      return fail(validated.code, validated.details);
    }
    notes.push('This is an older recovery file. Images and PDF captures may be missing.');
    return {
      ok: true,
      data: validated.data,
      summary: summarizeBackup(validated.data),
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : null,
      appVersion: null,
      contents: 'emergency',
      isLegacy: true,
      notes,
      repairs: validated.repairs,
      repairMessages: formatRepairMessages(validated.repairs),
    };
  }

  // Older file without `format` (Decision D3, Section 5.4)
  if (parsed.format === undefined && isLegacyStateShape(parsed)) {
    const stripped = toBackupData(parsed as Partial<PlayerAppState>);
    const validated = validateAndRepairData(stripped);
    if (!validated.ok) {
      return fail(validated.code, validated.details);
    }
    notes.push('This is an older recovery file. Images and PDF captures may be missing.');
    return {
      ok: true,
      data: validated.data,
      summary: summarizeBackup(validated.data),
      createdAt: null,
      appVersion: null,
      contents: 'emergency',
      isLegacy: true,
      notes,
      repairs: validated.repairs,
      repairMessages: formatRepairMessages(validated.repairs),
    };
  }

  return fail('NOT_A_BACKUP');
}

export async function parseBackupFile(file: File): Promise<ParseBackupResult> {
  if (!file || file.size === 0) {
    return fail('EMPTY_FILE');
  }
  if (file.size > MAX_BACKUP_BYTES) {
    return fail('TOO_LARGE');
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    return fail('READ_FAILED');
  }
  return parseBackupText(text, { byteSize: file.size });
}

export function buildCandidateState(
  data: BackupData,
  currentState: PlayerAppState,
  inventory: DeviceMediaInventory
): CandidateResult {
  let totalLocal = 0;
  let readyOnDevice = 0;
  let mayNeedOneClick = 0;
  let needVideoFile = 0;

  const playlists: Playlist[] = data.playlists.map((pl) => {
    const hasPersistentFolder = inventory.directoryHandleIds.has(pl.id);
    const videos: VideoItem[] = pl.videos.map((v) => {
      if (v.sourceType === 'local') {
        totalLocal += 1;
        const hasVaultBlob = inventory.blobIds.has(v.id);
        const hasFileHandle = inventory.fileHandleIds.has(v.id);
        if (hasVaultBlob) {
          readyOnDevice += 1;
        } else if (hasFileHandle || hasPersistentFolder) {
          mayNeedOneClick += 1;
        } else {
          needVideoFile += 1;
        }
        return {
          ...v,
          src: '',
          isEphemeral: true, // Always true for restored local lectures (Trap T6)
          hasVaultBlob,
          hasFileHandle,
        };
      }
      return {
        ...v,
        isEphemeral: false,
        hasVaultBlob: false,
        hasFileHandle: false,
      };
    });

    return {
      ...pl,
      hasPersistentFolder,
      videos,
    };
  });

  // Preserve current device's PIN, lock state, and avatar photo (Section 5.3)
  const curProfile = currentState.settings?.profile ?? DEFAULT_STUDIO_PROFILE;
  const mergedProfile: StudioProfile = {
    displayName: data.settings.profile.displayName,
    studyGoal: data.settings.profile.studyGoal,
    pinEnabled: Boolean(curProfile.pinEnabled),
    ...(curProfile.pinCode !== undefined ? { pinCode: curProfile.pinCode } : {}),
    signedIn: typeof curProfile.signedIn === 'boolean' ? curProfile.signedIn : true,
    ...(curProfile.avatarDataUrl !== undefined ? { avatarDataUrl: curProfile.avatarDataUrl } : {}),
  };

  const candidate: PlayerAppState = {
    playlists,
    activePlaylistId: data.activePlaylistId,
    activeVideoId: data.activeVideoId,
    bookmarks: data.bookmarks.map((b) => ({ ...b })),
    pdfQueue: data.pdfQueue.map((q) => ({ ...q })),
    flashcards: data.flashcards.map((c) => ({ ...c })),
    dailyStats: Object.fromEntries(
      Object.entries(data.dailyStats).map(([k, v]) => [k, { ...v }])
    ),
    studyPlan: data.studyPlan.map((s) => ({ ...s })),
    settings: {
      ...data.settings,
      profile: mergedProfile,
    },
    ...(data.game ? { game: data.game } : {}),
  };

  const expectedPlaylistCount = candidate.playlists.length;
  const expectedLectureCount = candidate.playlists.reduce((acc, p) => acc + p.videos.length, 0);

  const sanitized = sanitizeAppState(candidate, true);
  const actualPlaylistCount = sanitized.playlists.length;
  const actualLectureCount = sanitized.playlists.reduce((acc, p) => acc + p.videos.length, 0);

  if (actualPlaylistCount !== expectedPlaylistCount || actualLectureCount !== expectedLectureCount) {
    return {
      ok: false,
      code: 'INVALID_STRUCTURE',
      message: BACKUP_ERROR_MESSAGES.INVALID_STRUCTURE,
    };
  }

  return {
    ok: true,
    state: sanitized,
    localMediaSummary: {
      totalLocal,
      readyOnDevice,
      mayNeedOneClick,
      needVideoFile,
    },
  };
}

// Recursively removes PIN, photo, and blob: URLs at any depth for crash raw-recovery export (Section 9.3, Trap T9)
export function stripPrivateFieldsDeep(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') {
    return value.startsWith('blob:') ? '' : value;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return undefined;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => stripPrivateFieldsDeep(item, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (PRIVATE_KEYS.has(k)) continue;
    const cleaned = stripPrivateFieldsDeep(v, seen);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

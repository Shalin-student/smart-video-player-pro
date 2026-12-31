import type { GameState, HonestDay } from '../game/types';
import type { PaintAction } from '../lib/pauseCanvas';

export type ThemeMode = 'obsidian' | 'alabaster' | 'neobrutalism' | 'oled';

export type WhiteboardPaperStyle = 'plain' | 'lined' | 'grid';

export interface WhiteboardPage {
  id: string;
  paperStyle?: WhiteboardPaperStyle;
  /** Lightweight vector strokes, shapes, and formatted text boxes */
  actions: PaintAction[];
  /** Optional Word-style typed document paragraphs on this page */
  docText?: string;
  updatedAt: string;
}

export type AppView = 'home' | 'universe' | 'player' | 'analytics' | 'planning' | 'rank' | 'docs' | 'story';

export type VideoSourceType = 'demo' | 'local' | 'url' | 'youtube';

export type LoopMode = 'off' | 'single' | 'playlist' | 'ab';

export type BookmarkTag = 'concept' | 'important' | 'question' | 'review';

export interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  text: string;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  lang: string;
  cues: SubtitleCue[];
}

export interface SubtitleStyle {
  fontSize: number; // px, 14 - 36
  bgOpacity: number; // 0 - 1
  color: string;
  bottomOffset: number; // px, 24 - 140
  timeOffset: number; // seconds, -10 to +10
}

export interface VideoChapter {
  id: string;
  title: string;
  start: number;
  end: number;
}

export interface Bookmark {
  id: string;
  videoId: string;
  playlistId: string;
  timestamp: number;
  title: string;
  note: string;
  tag: BookmarkTag;
  thumbnail?: string;
  createdAt: string;
}

export interface PdfQueueItem {
  id: string;
  videoId: string;
  playlistId: string;
  timestamp: number;
  timestampLabel: string;
  label: string;
  note?: string;
  jpegDataUrl: string;
  width: number;
  height: number;
  createdAt: string;
}

export interface VideoItem {
  id: string;
  title: string;
  folder: string;
  sourceType: VideoSourceType;
  src: string;
  youtubeId?: string;
  duration: number;
  lastPosition: number;
  completed: boolean;
  watchTime: number;
  subtitleTracks: SubtitleTrack[];
  activeSubtitleId?: string;
  secondarySubtitleId?: string;
  chapters: VideoChapter[];
  heatmapBuckets?: number[]; // 24 normalized intensity buckets tracking rewatches/pauses/bookmarks
  notesMarkdown?: string; // Per-lesson rich Markdown notebook content
  notebookSnapshots?: { id: string; time: number; url: string }[]; // Persisted per-lesson notebook snapshots
  whiteboardPages?: WhiteboardPage[]; // Multi-page Fullscreen Whiteboard Notebook (persisted to IndexedDB on Export PDF)
  /** The parts that were really watched, in seconds: [from, to]. */
  seen?: [number, number][];
  /** It was really watched to its end and has given its rating. That happens only once. */
  earned?: boolean;
  addedAt: string;
  fileSize?: number;
  isEphemeral?: boolean;
  hasVaultBlob?: boolean;
  hasFileHandle?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  accentColor: string;
  coverThumbnail?: string; // Real captured video frame cover art
  videos: VideoItem[];
  createdAt: string;
  lastWatchedAt?: string;
  lastVideoId?: string;
  /** Where Taara sat in the universe at the last look, and how many lectures were finished then. */
  lastSeenStarId?: string;
  lastSeenDone?: number;
  hasPersistentFolder?: boolean;
  skipIntroSeconds?: number;
  skipOutroSeconds?: number;
  /** The YouTube playlist that these videos come from, to look for new ones later. */
  youtubeList?: string;
}

export interface PlaylistDayStats {
  seconds: number;
  videosCompleted: number;
  sessions: number;
  speedSum: number;
  speedSamples: number;
  /** Seconds of honest study in this playlist. */
  focus?: number;
}

export interface DailyWatchStats {
  date: string; // YYYY-MM-DD
  seconds: number;
  videosCompleted: number;
  sessions: number;
  speedSum: number;
  speedSamples: number;
  /** Per-playlist daily breakdown — tracked automatically for every playlist from its start date */
  byPlaylist?: Record<string, PlaylistDayStats>;
  /** What this day was worth for the rating. */
  honest?: HonestDay;
}

export type PlanStatus = 'scheduled' | 'in_progress' | 'completed' | 'missed';

export interface StudyPlanItem {
  id: string;
  date: string; // YYYY-MM-DD
  playlistId: string;
  videoId: string;
  videoTitle: string;
  playlistName: string;
  status: PlanStatus;
  note?: string;
}

export interface VideoFilters {
  brightness: number; // 50 - 180
  contrast: number; // 50 - 180
  saturate: number; // 0 - 200
  sepia: number; // 0 - 100
  invert: number; // 0 | 100
  zoom: number; // 100 - 200
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
}

export interface AudioEqSettings {
  enabled: boolean;
  volumeBoost: number; // 100 - 300 (%)
  preset: string;
  bands: [number, number, number, number, number]; // dB (-12 to +12) for 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz
  mono: boolean;
  silenceSkip: boolean;
  silenceThreshold: number; // 0.005 - 0.08
  silenceSpeed: number; // 1.5 - 3.5
}

export interface StudioProfile {
  displayName: string;
  studyGoal: string;
  avatarDataUrl?: string;
  pinEnabled: boolean;
  pinCode?: string;
  signedIn: boolean;
}

export interface HubCustomization {
  hubBadge: string;
  hubTitle: string;
  hubSubtitle: string;
  cardDensity: 'comfortable' | 'compact';
  showContinueBanner: boolean;
}

export interface PlayerSettings {
  theme: ThemeMode;
  playbackRate: number;
  volume: number; // 0 - 1
  muted: boolean;
  autoPlayNext: boolean;
  autoCompleteThreshold: number; // 0.85 - 0.99 (default 0.95)
  ambientGlow: boolean;
  showThumbPreview: boolean;
  /** YouTube in the quality that fits the size on the page. Missing or false: always the best one. */
  youTubeSavesData?: boolean;
  subtitleStyle: SubtitleStyle;
  filters: VideoFilters;
  audioEq: AudioEqSettings;
  dailyGoalMinutes: number;
  profile: StudioProfile;
  hub: HubCustomization;
}

export type FlashcardStatus = 'new' | 'learning' | 'mastered';

export interface Flashcard {
  id: string;
  videoId: string;
  playlistId: string;
  timestamp: number;
  front: string;
  back: string;
  thumbnail?: string;
  status: FlashcardStatus;
  reviews: number;
  easeFactor?: number; // SM-2 default 2.5, floor 1.3
  intervalDays?: number; // SM-2 days until next review
  repetitions?: number; // SM-2 consecutive successful reviews
  dueAt?: string; // ISO date/timestamp when due for review
  createdAt: string;
}

export interface PlayerAppState {
  playlists: Playlist[];
  activePlaylistId: string;
  activeVideoId: string;
  bookmarks: Bookmark[];
  pdfQueue: PdfQueueItem[];
  flashcards: Flashcard[];
  dailyStats: Record<string, DailyWatchStats>;
  studyPlan: StudyPlanItem[];
  settings: PlayerSettings;
  /** Rating, quests and rewards. Missing in libraries from older versions, then it is made from their history. */
  game?: GameState;
}

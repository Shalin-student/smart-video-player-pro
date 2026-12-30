import { DailyWatchStats, Flashcard, Playlist, SubtitleCue } from '../types/player';
import { formatTime, generateId, toLocalDateKey } from '../utils/format';

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'and', 'a', 'an', 'to', 'of', 'for', 'in', 'with', 'that',
  'this', 'it', 'from', 'or', 'as', 'are', 'be', 'by', 'you', 'your', 'we', 'can', 'will',
  'into', 'over', 'here', 'there', 'just', 'now', 'all', 'any', 'how', 'when', 'what', 'not',
  'but', 'has', 'have', 'had', 'was', 'were', 'been', 'they', 'their', 'them', 'our', 'about',
]);

export interface SummaryBullet {
  timestamp: number;
  text: string;
  score: number;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

// 100% offline TF-IDF extractive summarizer over subtitle cues
export function summarizeTranscriptCues(cues: SubtitleCue[], maxBullets = 4): SummaryBullet[] {
  if (!cues || cues.length === 0) return [];
  if (cues.length <= maxBullets) {
    return cues.map((c) => ({ timestamp: c.start, text: c.text.replace(/\s+/g, ' ').trim(), score: 1 }));
  }

  const docFreq = new Map<string, number>();
  const cueTokens = cues.map((c) => {
    const tokens = tokenize(c.text);
    const unique = new Set(tokens);
    unique.forEach((t) => docFreq.set(t, (docFreq.get(t) ?? 0) + 1));
    return tokens;
  });

  const N = cues.length;
  const scored = cues.map((cue, idx) => {
    const tokens = cueTokens[idx];
    if (tokens.length === 0) return { cue, score: 0 };
    const tf = new Map<string, number>();
    tokens.forEach((t) => tf.set(t, (tf.get(t) ?? 0) + 1));

    let sum = 0;
    tf.forEach((freq, term) => {
      const df = docFreq.get(term) ?? 1;
      const idf = Math.log((N + 1) / (df + 0.5)) + 1;
      sum += (freq / tokens.length) * idf;
    });

    // Slight boost for instructional cues & medium length sentences
    const cleanText = cue.text.replace(/\s+/g, ' ').trim();
    const lenBoost = cleanText.length >= 35 && cleanText.length <= 160 ? 1.2 : 0.9;
    const actionBoost = /\b(press|enable|click|toggle|boost|export|search|step|loop|key|important)\b/i.test(cleanText)
      ? 1.18
      : 1.0;

    return { cue, score: sum * lenBoost * actionBoost };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxBullets)
    .sort((a, b) => a.cue.start - b.cue.start)
    .map((item) => ({
      timestamp: item.cue.start,
      text: item.cue.text.replace(/\s+/g, ' ').trim(),
      score: Number(item.score.toFixed(2)),
    }));
}

// 100% offline auto-flashcard generator from subtitle transcript
export function generateFlashcardsFromCues(
  cues: SubtitleCue[],
  videoId: string,
  playlistId: string,
  videoTitle: string,
  existingFronts: Set<string>,
  maxCards = 4
): Flashcard[] {
  const bullets = summarizeTranscriptCues(cues, maxCards);
  const now = new Date().toISOString();
  const created: Flashcard[] = [];

  bullets.forEach((b, idx) => {
    const front = `Key concept #${idx + 1} from "${videoTitle}" @ ${formatTime(b.timestamp)}?`;
    if (existingFronts.has(front.toLowerCase())) return;
    existingFronts.add(front.toLowerCase());
    created.push({
      id: generateId('fc'),
      videoId,
      playlistId,
      timestamp: b.timestamp,
      front,
      back: b.text,
      status: 'new',
      reviews: 0,
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      createdAt: now,
    });
  });

  return created;
}

// Personal Rewatch / Difficulty Heatmap Bucketing (24 buckets across video duration)
export const HEATMAP_BUCKET_COUNT = 24;

export function bumpHeatmapBucket(
  buckets: number[] | undefined,
  timeSeconds: number,
  durationSeconds: number,
  weight = 1
): number[] {
  const next =
    Array.isArray(buckets) && buckets.length === HEATMAP_BUCKET_COUNT
      ? buckets.slice()
      : Array(HEATMAP_BUCKET_COUNT).fill(0);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return next;
  const ratio = Math.max(0, Math.min(0.999, timeSeconds / durationSeconds));
  const idx = Math.floor(ratio * HEATMAP_BUCKET_COUNT);
  next[idx] = Math.min(20, (next[idx] ?? 0) + weight);
  return next;
}

export interface CourseEtaResult {
  /** Seconds of lectures that are not watched yet. */
  remainingSeconds: number;
  /** Study time per calendar day, from the last 14 days. */
  dailyPaceSeconds: number;
  /** null: not enough study time yet for an honest guess. */
  estimatedDays: number | null;
  targetDateLabel: string;
  /** Time won by watching faster than 1x. */
  timeSavedSeconds: number;
}

/** Without this much study time in the last 14 days there is no finish date. */
export const ETA_MIN_WATCH_SECONDS = 30 * 60;
const PACE_DAYS = 14;

/** Mean speed of some days. A day with more study time counts more. */
export function averageSpeed(days: Iterable<DailyWatchStats>): number {
  let seconds = 0;
  let sum = 0;
  for (const day of days) {
    if (day.speedSamples <= 0 || day.seconds <= 0) continue;
    seconds += day.seconds;
    sum += (day.speedSum / day.speedSamples) * day.seconds;
  }
  return seconds > 0 ? sum / seconds : 1;
}

export function computeCourseEtaAndTimeSaved(
  playlists: Playlist[],
  dailyStats: Record<string, DailyWatchStats>,
  now: Date = new Date()
): CourseEtaResult {
  const remainingSeconds = playlists
    .flatMap((p) => p.videos)
    .reduce((sum, v) => sum + (v.completed ? 0 : Math.max(0, (v.duration || 0) - (v.lastPosition || 0))), 0);

  const all = Object.values(dailyStats);
  const timeSavedSeconds = Math.round(
    all.reduce((sum, day) => sum + day.seconds * Math.max(0, averageSpeed([day]) - 1), 0)
  );

  // The pace counts every day since the first study day of the last two weeks, also days without study.
  // Otherwise somebody who studies on two days a week would get a date that is much too early.
  const recent: DailyWatchStats[] = [];
  let days = 0;
  for (let i = 0; i < PACE_DAYS; i++) {
    const date = new Date(now);
    date.setDate(now.getDate() - i);
    const day = dailyStats[toLocalDateKey(date)];
    if (!day || day.seconds <= 0) continue;
    recent.push(day);
    days = i + 1;
  }
  const studied = recent.reduce((sum, day) => sum + day.seconds, 0);
  const dailyPaceSeconds = days > 0 ? studied / days : 0;
  const result = { remainingSeconds, dailyPaceSeconds, timeSavedSeconds };

  if (remainingSeconds <= 0) return { ...result, estimatedDays: 0, targetDateLabel: 'Completed!' };
  if (studied < ETA_MIN_WATCH_SECONDS) {
    const minutes = Math.max(1, Math.ceil((ETA_MIN_WATCH_SECONDS - studied) / 60));
    return { ...result, estimatedDays: null, targetDateLabel: `Need ${minutes}m more` };
  }
  // At 1.5x, one hour of lecture takes 40 minutes
  const estimatedDays = Math.max(1, Math.ceil(remainingSeconds / averageSpeed(recent) / dailyPaceSeconds));
  const target = new Date(now);
  target.setDate(now.getDate() + estimatedDays);
  const otherYear = target.getFullYear() !== now.getFullYear();
  return {
    ...result,
    estimatedDays,
    targetDateLabel: target.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: otherYear ? 'numeric' : undefined }),
  };
}

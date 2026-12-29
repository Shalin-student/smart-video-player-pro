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
  remainingSeconds: number;
  dailyPaceSeconds: number;
  estimatedDays: number | null;
  targetDateLabel: string;
  timeSavedSeconds: number;
}

/** Minimum rolling 14-day study time required before forecasting a Completion ETA (30 minutes). */
export const ETA_MIN_WATCH_SECONDS = 30 * 60;

export function computeCourseEtaAndTimeSaved(
  playlists: Playlist[],
  dailyStats: Record<string, DailyWatchStats>,
  now: Date = new Date()
): CourseEtaResult {
  const allVideos = playlists.flatMap((p) => p.videos);
  const completedCount = allVideos.filter((v) => v.completed).length;
  const remainingSeconds = allVideos.reduce((acc, v) => {
    if (v.completed) return acc;
    const rem = Math.max(0, (v.duration || 0) - (v.lastPosition || 0));
    return acc + rem;
  }, 0);

  // Rolling 14-day average pace across active days
  let rollingSec = 0;
  let activeDays = 0;
  for (let i = 0; i < 14; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const stat = dailyStats[toLocalDateKey(d)];
    if (stat && stat.seconds > 0) {
      rollingSec += stat.seconds;
      activeDays++;
    }
  }
  const dailyPaceSeconds = activeDays > 0 ? rollingSec / activeDays : 0;

  // Estimate effective time saved via >1x playback speeds
  let timeSavedSeconds = 0;
  Object.values(dailyStats).forEach((d) => {
    const avgSpd = d.speedSamples > 0 ? d.speedSum / d.speedSamples : 1;
    if (avgSpd > 1) {
      timeSavedSeconds += d.seconds * (avgSpd - 1);
    }
  });

  if (remainingSeconds <= 0) {
    return {
      remainingSeconds: 0,
      dailyPaceSeconds,
      estimatedDays: 0,
      targetDateLabel: 'Completed!',
      timeSavedSeconds: Math.round(timeSavedSeconds),
    };
  }

  // Honest ETA gate: never fabricate a completion date from just a few minutes (e.g. 3 min) of study!
  const hasEnoughData =
    rollingSec >= ETA_MIN_WATCH_SECONDS || (completedCount >= 1 && rollingSec >= 10 * 60);

  if (!hasEnoughData || dailyPaceSeconds <= 0) {
    const minsNeeded = Math.max(1, Math.ceil((ETA_MIN_WATCH_SECONDS - rollingSec) / 60));
    return {
      remainingSeconds,
      dailyPaceSeconds,
      estimatedDays: null,
      targetDateLabel: rollingSec > 0 ? `Need ${minsNeeded}m more` : 'Need 30m+ study',
      timeSavedSeconds: Math.round(timeSavedSeconds),
    };
  }

  const estimatedDays = Math.max(1, Math.ceil(remainingSeconds / dailyPaceSeconds));
  const target = new Date(now);
  target.setDate(now.getDate() + estimatedDays);
  const targetDateLabel = target.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return {
    remainingSeconds,
    dailyPaceSeconds,
    estimatedDays,
    targetDateLabel,
    timeSavedSeconds: Math.round(timeSavedSeconds),
  };
}

import { DailyWatchStats, Playlist, PlaylistDayStats } from '../types/player';
import { toLocalDateKey } from '../utils/format';

/**
 * Records a playback watch tick and/or video completion into BOTH the global day totals
 * AND the specific playlist's personal daily history (`byPlaylist[playlistId]`).
 * Works automatically for every existing and future playlist (even playlists added months later!).
 */
export function recordDailyPlaylistActivity(
  dailyStats: Record<string, DailyWatchStats>,
  dateKey: string,
  playlistId: string | undefined,
  deltaWatchSec: number,
  videosCompletedDelta: number,
  speed: number
): Record<string, DailyWatchStats> {
  if (deltaWatchSec <= 0 && videosCompletedDelta <= 0) return dailyStats;

  const existingDay: DailyWatchStats = dailyStats[dateKey] ?? {
    date: dateKey,
    seconds: 0,
    videosCompleted: 0,
    sessions: 1,
    speedSum: 0,
    speedSamples: 0,
  };

  let nextByPlaylist = existingDay.byPlaylist;
  if (playlistId) {
    const prevPlDay: PlaylistDayStats = existingDay.byPlaylist?.[playlistId] ?? {
      seconds: 0,
      videosCompleted: 0,
      sessions: 1,
      speedSum: 0,
      speedSamples: 0,
    };
    nextByPlaylist = {
      ...(existingDay.byPlaylist ?? {}),
      [playlistId]: {
        ...prevPlDay,
        seconds: prevPlDay.seconds + Math.max(0, deltaWatchSec),
        videosCompleted: prevPlDay.videosCompleted + Math.max(0, videosCompletedDelta),
        speedSum: prevPlDay.speedSum + (deltaWatchSec > 0 ? speed : 0),
        speedSamples: prevPlDay.speedSamples + (deltaWatchSec > 0 ? 1 : 0),
      },
    };
  }

  return {
    ...dailyStats,
    [dateKey]: {
      ...existingDay,
      seconds: existingDay.seconds + Math.max(0, deltaWatchSec),
      videosCompleted: existingDay.videosCompleted + Math.max(0, videosCompletedDelta),
      speedSum: existingDay.speedSum + (deltaWatchSec > 0 ? speed : 0),
      speedSamples: existingDay.speedSamples + (deltaWatchSec > 0 ? 1 : 0),
      ...(nextByPlaylist ? { byPlaylist: nextByPlaylist } : {}),
    },
  };
}

/**
 * Projects global `dailyStats` down to ONLY one specific playlist's personal daily timeline.
 * Returns a standard `Record<string, DailyWatchStats>` so streaks, monthly heatmaps,
 * yearly 365-day heatmaps, 6-month velocity, weekday focus, and course ETA all work identically!
 */
export function extractPlaylistDailyStats(
  playlistId: string,
  dailyStats: Record<string, DailyWatchStats>
): Record<string, DailyWatchStats> {
  const out: Record<string, DailyWatchStats> = {};
  for (const [dateKey, day] of Object.entries(dailyStats)) {
    const plDay = day?.byPlaylist?.[playlistId];
    if (!plDay) continue;
    if (plDay.seconds > 0 || plDay.videosCompleted > 0 || plDay.sessions > 0) {
      out[dateKey] = {
        date: day.date || dateKey,
        seconds: plDay.seconds,
        videosCompleted: plDay.videosCompleted,
        sessions: plDay.sessions,
        speedSum: plDay.speedSum,
        speedSamples: plDay.speedSamples,
      };
    }
  }
  return out;
}

/** Parses YYYY-MM-DD in local midnight safely without UTC day shift. */
export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Computes whole calendar days between two YYYY-MM-DD local date keys (inclusive >= 1 when start <= end). */
export function calendarDaysInclusive(startKey: string, endKey: string): number {
  const a = parseLocalDateKey(startKey);
  const b = parseLocalDateKey(endKey);
  const diffMs = b.getTime() - a.getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 1;
  return Math.max(1, Math.round(diffMs / 86_400_000) + 1);
}

export interface PlaylistTimelineMeta {
  startDateKey: string;
  startedDateLabel: string;
  daysSinceStart: number;
  activeDaysSinceStart: number;
  consistencyPct: number;
  dailyTrackedSeconds: number;
  videoWatchSeconds: number;
  effectiveWatchSeconds: number;
  hasLegacyUntrackedTime: boolean;
}

/**
 * Computes fair, adaptive lifetime metrics for a specific playlist anchored to the exact day
 * that playlist was created (or its earliest recorded study day, whichever is earlier).
 * A playlist added 3 months later is NEVER penalized for the 90 days before it existed!
 */
export function getPlaylistTimelineMeta(
  playlist: Playlist,
  playlistDailyStats: Record<string, DailyWatchStats>,
  now: Date = new Date()
): PlaylistTimelineMeta {
  const todayKey = toLocalDateKey(now);

  let createdKey = todayKey;
  if (playlist.createdAt) {
    const parsed = new Date(playlist.createdAt);
    if (!Number.isNaN(parsed.getTime())) {
      createdKey = toLocalDateKey(parsed);
    }
  }

  let earliestActivityKey: string | null = null;
  let dailyTrackedSeconds = 0;
  let activeDaysSinceStart = 0;

  for (const [dateKey, st] of Object.entries(playlistDailyStats)) {
    if (st.seconds > 0 || st.videosCompleted > 0) {
      if (!earliestActivityKey || dateKey < earliestActivityKey) {
        earliestActivityKey = dateKey;
      }
      dailyTrackedSeconds += st.seconds;
    }
  }

  // Clamp start date to <= todayKey and include earliest recorded activity if earlier than createdAt
  let startDateKey = createdKey > todayKey ? todayKey : createdKey;
  if (earliestActivityKey && earliestActivityKey < startDateKey) {
    startDateKey = earliestActivityKey;
  }

  for (const [dateKey, st] of Object.entries(playlistDailyStats)) {
    if (dateKey >= startDateKey && dateKey <= todayKey && (st.seconds > 0 || st.videosCompleted > 0)) {
      activeDaysSinceStart += 1;
    }
  }

  const daysSinceStart = calendarDaysInclusive(startDateKey, todayKey);
  const consistencyPct = Math.min(100, Math.round((activeDaysSinceStart / daysSinceStart) * 100));

  const videoWatchSeconds = playlist.videos.reduce((acc, v) => acc + (v.watchTime || 0), 0);
  const effectiveWatchSeconds = Math.max(dailyTrackedSeconds, videoWatchSeconds);
  const hasLegacyUntrackedTime = videoWatchSeconds > dailyTrackedSeconds + 60;

  const startDateObj = parseLocalDateKey(startDateKey);
  const startedDateLabel = startDateObj.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return {
    startDateKey,
    startedDateLabel,
    daysSinceStart,
    activeDaysSinceStart,
    consistencyPct,
    dailyTrackedSeconds,
    videoWatchSeconds,
    effectiveWatchSeconds,
    hasLegacyUntrackedTime,
  };
}

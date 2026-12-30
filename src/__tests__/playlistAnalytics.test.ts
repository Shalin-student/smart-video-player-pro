import { describe, expect, it } from 'vitest';
import { DailyWatchStats, Playlist } from '../types/player';
import {
  extractPlaylistDailyStats,
  getPlaylistTimelineMeta,
  recordDailyPlaylistActivity,
} from '../lib/playlistAnalytics';
import { calculateStreaks, createDefaultState, STREAK_MIN_SECONDS } from '../lib/storage';
import { computeCourseEtaAndTimeSaved } from '../lib/lectureIntelligence';
import { createBackupFile, parseBackupText } from '../lib/backup';
import { toLocalDateKey } from '../utils/format';

function makePlaylist(id: string, name: string, createdAt: string, durations: number[], doneCount: number): Playlist {
  return {
    id,
    name,
    description: '',
    accentColor: '#4452ff',
    createdAt,
    videos: durations.map((dur, idx) => ({
      id: `${id}-v${idx + 1}`,
      title: `${String(idx + 1).padStart(2, '0')} - Lesson ${idx + 1}`,
      folder: name,
      sourceType: 'local',
      src: '',
      duration: dur,
      lastPosition: idx < doneCount ? dur : 0,
      completed: idx < doneCount,
      watchTime: idx < doneCount ? dur : 0,
      subtitleTracks: [],
      chapters: [],
      addedAt: createdAt,
    })),
  };
}

describe('Per-Playlist Personal Tracking & Adaptive Timeline', () => {
  it('records independent daily progress for a playlist added 3 months later without distorting its consistency or ETA', () => {
    const now = new Date(2026, 11, 27, 12, 0, 0); // Dec 27, 2026
    const daysAgoIso = (n: number) => {
      const d = new Date(now);
      d.setDate(now.getDate() - n);
      return d.toISOString();
    };
    const daysAgoKey = (n: number) => {
      const d = new Date(now);
      d.setDate(now.getDate() - n);
      return toLocalDateKey(d);
    };

    const oldPl = makePlaylist('pl-old', 'SSC Maths (3 Months Old)', daysAgoIso(90), [3600, 3600, 3600, 3600], 3);
    const newPl = makePlaylist('pl-new', 'SSC Polity (Added 5 Days Ago)', daysAgoIso(4), [1800, 1800, 1800, 1800], 2);

    let stats: Record<string, DailyWatchStats> = {};
    // Old playlist studied on 45 days over the past 90 days
    for (let d = 90; d >= 2; d -= 2) {
      stats = recordDailyPlaylistActivity(stats, daysAgoKey(d), oldPl.id, 2400, d % 10 === 0 ? 1 : 0, 1.5);
    }
    // New playlist added 4 days ago (5 calendar days inclusive: days 4, 3, 2, 1, 0) and studied 4 of those 5 days (50+ min/day = 3600s)!
    for (const d of [4, 3, 1, 0]) {
      stats = recordDailyPlaylistActivity(stats, daysAgoKey(d), newPl.id, 3600, d === 4 || d === 0 ? 1 : 0, 1.25);
    }

    const oldScoped = extractPlaylistDailyStats(oldPl.id, stats);
    const newScoped = extractPlaylistDailyStats(newPl.id, stats);

    // Zero cross-contamination: newPl only has its own 4 days!
    expect(Object.keys(newScoped)).toHaveLength(4);
    expect(Object.keys(oldScoped)).toHaveLength(45);

    const newMeta = getPlaylistTimelineMeta(newPl, newScoped, now);
    expect(newMeta.startDateKey).toBe(daysAgoKey(4));
    expect(newMeta.daysSinceStart).toBe(5);
    expect(newMeta.activeDaysSinceStart).toBe(4);
    expect(newMeta.consistencyPct).toBe(80); // 4/5 days = 80%, NOT 4/365!
    expect(newMeta.effectiveWatchSeconds).toBe(14400);

    // New playlist's own streak (days 0 and 1 >= 50m -> 2 days) & own ETA (3600s remaining / 3600s/day -> 1 day!)
    const newStreak = calculateStreaks(newScoped);
    expect(newStreak.best).toBe(2);

    const newEta = computeCourseEtaAndTimeSaved([newPl], newScoped, now);
    expect(newEta.remainingSeconds).toBe(3600);
    expect(newEta.estimatedDays).toBe(1);
  });

  it('requires 50+ minutes/day for a streak day and 30+ minutes of study before forecasting an ETA', () => {
    const now = new Date(2026, 11, 29, 10, 0, 0);
    const todayKey = toLocalDateKey(now);
    const pl = makePlaylist('pl-reas', 'SSC Reasoning', now.toISOString(), [3600, 3600, 3600], 0);

    // 4 seconds or 3 minutes must NOT grant a streak day or fabricate a completion ETA!
    const tinyStats = recordDailyPlaylistActivity({}, todayKey, pl.id, 180, 0, 1.0);
    const tinyStreak = calculateStreaks(tinyStats, STREAK_MIN_SECONDS, now);
    expect(tinyStreak.current).toBe(0);
    expect(tinyStreak.best).toBe(0);
    expect(tinyStreak.todayQualified).toBe(false);

    const tinyEta = computeCourseEtaAndTimeSaved([pl], tinyStats, now);
    expect(tinyEta.estimatedDays).toBeNull();
    expect(tinyEta.targetDateLabel).toContain('Need');

    // 49 minutes (2940s) still does NOT qualify for a 50m streak, while 50 minutes (3000s) DOES!
    const almostStats = recordDailyPlaylistActivity({}, todayKey, pl.id, 2940, 0, 1.0);
    expect(calculateStreaks(almostStats, STREAK_MIN_SECONDS, now).best).toBe(0);

    const qualifiedStats = recordDailyPlaylistActivity({}, todayKey, pl.id, 3000, 0, 1.0);
    // Counted from the day of the example, not from the day on which the test runs
    const streak = calculateStreaks(qualifiedStats, STREAK_MIN_SECONDS, now);
    expect(streak.best).toBe(1);
    expect(streak.todayQualified).toBe(true);
    expect(computeCourseEtaAndTimeSaved([pl], qualifiedStats, now).estimatedDays).toBeGreaterThanOrEqual(1);
  });

  it('preserves per-playlist dailyStats.byPlaylist across Backup export and restore round-trip', async () => {
    const base = createDefaultState();
    const pl = makePlaylist('pl-hist', 'SSC History', '2026-12-20T09:00:00.000Z', [1200, 1200], 1);
    const dailyStats = recordDailyPlaylistActivity({}, '2026-12-27', pl.id, 1500, 1, 1.4);

    const state = {
      ...base,
      playlists: [pl],
      activePlaylistId: pl.id,
      activeVideoId: pl.videos[0].id,
      dailyStats,
    };

    const exported = await createBackupFile(state);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const parsed = await parseBackupText(exported.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.dailyStats['2026-12-27']?.byPlaylist?.[pl.id]).toEqual({
      seconds: 1500,
      videosCompleted: 1,
      sessions: 1,
      speedSum: 1.4,
      speedSamples: 1,
    });
  });
});

import { DailyWatchStats, Playlist } from '../types/player';
import { toLocalDateKey } from '../utils/format';
import { parseLocalDateKey } from './playlistAnalytics';
import { STREAK_MIN_SECONDS } from './storage';

export type DayStats = Record<string, DailyWatchStats>;

/** 0: no study. From 2 on the day counts for the streak. */
export type StudyLevel = 0 | 1 | 2 | 3 | 4;
export const LEVEL_NAMES = ['No study', 'Under 50 min', '50 min or more', '2 hours or more', '4 hours or more'];

export function levelOf(seconds: number): StudyLevel {
  if (seconds <= 0) return 0;
  if (seconds < STREAK_MIN_SECONDS) return 1;
  if (seconds < 2 * 3600) return 2;
  return seconds < 4 * 3600 ? 3 : 4;
}

export interface StudyDay {
  key: string;
  day: number;
  seconds: number;
  finished: number;
  level: StudyLevel;
  isToday: boolean;
  future: boolean;
  /** The playlist was not in the library yet. */
  before: boolean;
  /** The playlist was added on this day. */
  isStart: boolean;
}

function studyDay(date: Date, stats: DayStats, startKey: string | null, todayKey: string): StudyDay {
  const key = toLocalDateKey(date);
  const future = key > todayKey;
  const before = startKey !== null && key < startKey;
  const seconds = future || before ? 0 : (stats[key]?.seconds ?? 0);
  return {
    key,
    day: date.getDate(),
    seconds,
    finished: future || before ? 0 : (stats[key]?.videosCompleted ?? 0),
    level: levelOf(seconds),
    isToday: key === todayKey,
    future,
    before,
    isStart: key === startKey,
  };
}

/** The days of a month. `null` fills the cells before the first day, a week starts on Sunday. */
export function monthDays(year: number, month: number, stats: DayStats, startKey: string | null, now = new Date()): (StudyDay | null)[] {
  const todayKey = toLocalDateKey(now);
  const count = new Date(year, month + 1, 0).getDate();
  return [
    ...Array<null>(new Date(year, month, 1).getDay()).fill(null),
    ...Array.from({ length: count }, (_, i) => studyDay(new Date(year, month, i + 1), stats, startKey, todayKey)),
  ];
}

/** The last 53 weeks, one column for each week. */
export function yearWeeks(stats: DayStats, startKey: string | null, now = new Date()): StudyDay[][] {
  const todayKey = toLocalDateKey(now);
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() - 52 * 7);
  return Array.from({ length: 53 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) =>
      studyDay(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + week * 7 + day), stats, startKey, todayKey)
    )
  );
}

export type TrendRange = 'days' | 'weeks' | 'months';
export interface TrendBar {
  key: string;
  label: string;
  title: string;
  seconds: number;
}

const short = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString(undefined, options);

/** Study time of the last 14 days, 12 weeks or 12 months. */
export function studyTrend(stats: DayStats, range: TrendRange, now = new Date()): TrendBar[] {
  const secondsOf = (from: Date, to: Date) => {
    const first = toLocalDateKey(from);
    const last = toLocalDateKey(to);
    return Object.entries(stats).reduce((sum, [key, day]) => (key >= first && key <= last ? sum + day.seconds : sum), 0);
  };
  const at = (year: number, month: number, day: number) => new Date(year, month, day);
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];

  if (range === 'days')
    return Array.from({ length: 14 }, (_, i) => {
      const date = at(y, m, d - 13 + i);
      return {
        key: toLocalDateKey(date),
        label: String(date.getDate()),
        title: short(date, { weekday: 'short', day: 'numeric', month: 'short' }),
        seconds: secondsOf(date, date),
      };
    });
  if (range === 'weeks')
    return Array.from({ length: 12 }, (_, i) => {
      const from = at(y, m, d - now.getDay() - (11 - i) * 7);
      const to = at(from.getFullYear(), from.getMonth(), from.getDate() + 6);
      return {
        key: toLocalDateKey(from),
        label: short(from, { day: 'numeric', month: 'short' }),
        title: `Week of ${short(from, { day: 'numeric', month: 'short' })}`,
        seconds: secondsOf(from, to),
      };
    });
  return Array.from({ length: 12 }, (_, i) => {
    const from = at(y, m - 11 + i, 1);
    return {
      key: toLocalDateKey(from),
      label: short(from, { month: 'short' }),
      title: short(from, { month: 'long', year: 'numeric' }),
      seconds: secondsOf(from, at(from.getFullYear(), from.getMonth() + 1, 0)),
    };
  });
}

/** Mean study time of each weekday in the last 12 weeks (or since the first study day). */
export function weekdayMeans(stats: DayStats, now = new Date()): TrendBar[] {
  const today = parseLocalDateKey(toLocalDateKey(now));
  const first = Object.keys(stats).sort()[0];
  const sums = Array<number>(7).fill(0);
  const counts = Array<number>(7).fill(0);
  for (let i = 0; i < 84; i++) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = toLocalDateKey(date);
    if (!first || key < first) break;
    sums[date.getDay()] += stats[key]?.seconds ?? 0;
    counts[date.getDay()] += 1;
  }
  return sums.map((sum, i) => {
    const day = new Date(2024, 8, 1 + i); // 1 September 2024 was a Sunday
    return {
      key: String(i),
      label: short(day, { weekday: 'short' }),
      title: `${short(day, { weekday: 'long' })}, on average`,
      seconds: counts[i] > 0 ? sum / counts[i] : 0,
    };
  });
}

const STEPS_MIN = [5, 10, 15, 30, 60, 120, 180, 240, 300, 600, 1200, 1800, 3000, 6000, 12000];

/** Round numbers for the axis of a chart, at most four of them. */
export function timeAxis(maxSeconds: number): { max: number; ticks: number[] } {
  const step = (STEPS_MIN.find((minutes) => minutes * 60 * 3 >= maxSeconds) ?? Math.ceil(maxSeconds / 180)) * 60;
  const count = Math.max(1, Math.ceil(maxSeconds / step));
  return { max: step * count, ticks: Array.from({ length: count + 1 }, (_, i) => i * step) };
}

export interface HardMoment {
  playlistId: string;
  videoId: string;
  title: string;
  time: number;
  /** How often the student went back here. */
  times: number;
}

/** The parts of lectures that the student played again most often. */
export function hardMoments(playlists: Playlist[], limit = 5): HardMoment[] {
  const found: HardMoment[] = [];
  for (const playlist of playlists)
    for (const video of playlist.videos) {
      const buckets = video.heatmapBuckets ?? [];
      const most = Math.max(0, ...buckets);
      if (most < 4 || video.duration <= 0) continue;
      const time = Math.floor((buckets.indexOf(most) / buckets.length) * video.duration);
      // Every time that the student goes back, the part gets two points
      found.push({ playlistId: playlist.id, videoId: video.id, title: video.title, time, times: Math.round(most / 2) });
    }
  return found.sort((a, b) => b.times - a.times).slice(0, limit);
}

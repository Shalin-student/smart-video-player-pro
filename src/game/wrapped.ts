import { averageSpeed } from '../lib/lectureIntelligence';
import { parseLocalDateKey } from '../lib/playlistAnalytics';
import { calculateStreaks } from '../lib/storage';
import { levelOf } from '../lib/studyStats';
import type { DailyWatchStats, Playlist } from '../types/player';
import { daysBetween, mondayOf, shiftDay } from './calendar';
import type { Playing } from './engine';
import { minutesOf } from './quests';
import { START_RATING } from './rating';
import { skillOf } from './skills';

export type RecapKind = 'week' | 'month' | 'year' | 'playlist';

export interface Archetype {
  name: string;
  about: string;
}
export interface HeatDay {
  day: string;
  minutes: number;
  /** 0 to 4, or null for a day that is not over yet. */
  level: number | null;
}

/** The numbers of a week, a month, a year or a playlist, for a picture that can be shared. */
export interface Recap {
  kind: RecapKind;
  /** Two short lines, like "My" and "December". */
  heading: [string, string];
  when: string;
  minutes: number;
  /** Lectures that were finished. For a playlist also how many it has. */
  lectures: number;
  ofLectures?: number;
  /** Days with study, and all days until today. */
  days: number;
  allDays: number;
  streak: number;
  /** Longest focus without a break, in minutes. */
  longest: number;
  bestDay: { day: string; minutes: number } | null;
  /** Time won by watching faster, in minutes. */
  saved: number;
  rating: number;
  change: number;
  archetype: Archetype;
  heat: HeatDay[];
  /** The level of the playlist. */
  level?: number;
  /** Names of playlists. A private picture does not show them. */
  playlist?: string;
  top: { name: string; minutes: number }[];
}

const LEAST_MINUTES = 5;

/** Who learns like this? The clearest habit wins. */
export function archetypeOf(days: DailyWatchStats[], longest: number, allDays: number): Archetype {
  const hours = Array<number>(24).fill(0);
  let weekend = 0;
  let total = 0;
  let notes = 0;
  for (const day of days) {
    day.honest?.hours.forEach((minutes, i) => (hours[i] += minutes));
    notes += day.honest?.notes ?? 0;
    const minutes = minutesOf(day);
    total += minutes;
    if ([0, 6].includes(parseLocalDateKey(day.date).getDay())) weekend += minutes;
  }
  const known = hours.reduce((sum, minutes) => sum + minutes, 0);
  const share = (from: number, to: number) =>
    known < 30 ? 0 : hours.reduce((sum, minutes, i) => ((from < to ? i >= from && i < to : i >= from || i < to) ? sum + minutes : sum), 0) / known;
  const active = days.filter((day) => minutesOf(day) >= 10).length;

  if (share(4, 8) >= 0.35) return { name: '5 AM Monk', about: 'Learns while the city still sleeps' };
  if (share(22, 4) >= 0.35) return { name: 'Midnight Grinder', about: 'The best ideas come after ten' };
  if (longest >= 100) return { name: 'Marathon Mind', about: `${Math.floor(longest)} minutes in one go` };
  if (averageSpeed(days) >= 1.6) return { name: 'Speed Runner', about: `Watches at ${averageSpeed(days).toFixed(1)}× and keeps up` };
  if (allDays >= 5 && active >= allDays * 0.85) return { name: 'Steady Engine', about: 'Shows up every single day' };
  if (total > 0 && allDays >= 7 && weekend / total >= 0.55) return { name: 'Weekend Warrior', about: 'Two free days, one mission' };
  if (notes >= 12) return { name: 'Note Ninja', about: `${notes} notes and pictures saved` };
  if (share(17, 22) >= 0.45) return { name: 'Evening Climber', about: 'One more lecture before dinner' };
  if (share(12, 17) >= 0.45) return { name: 'Afternoon Scholar', about: 'Turns sleepy hours into progress' };
  return { name: 'Rising Star', about: 'Just getting started' };
}

const short = (key: string, year = false) =>
  parseLocalDateKey(key).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });

/** The rating at the end of a day. */
function ratingOn(history: readonly [string, number][], day: string): number {
  let rating = START_RATING;
  for (const [key, value] of history) {
    if (key > day) break;
    rating = value;
  }
  return rating;
}

function span(kind: Exclude<RecapKind, 'playlist'>, today: string): { from: string; to: string; heading: [string, string] } {
  const date = parseLocalDateKey(today);
  if (kind === 'week') return { from: mondayOf(today), to: shiftDay(mondayOf(today), 6), heading: ['My study', 'week'] };
  if (kind === 'month') {
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    const month = today.slice(0, 8);
    return { from: `${month}01`, to: `${month}${last}`, heading: ['My', date.toLocaleDateString('en-GB', { month: 'long' })] };
  }
  return { from: `${date.getFullYear()}-01-01`, to: `${date.getFullYear()}-12-31`, heading: ['My study year', String(date.getFullYear())] };
}

const onlyOf = (day: DailyWatchStats, playlistId: string): DailyWatchStats | null => {
  const own = day.byPlaylist?.[playlistId];
  if (!own || own.seconds <= 0) return null;
  return { ...own, date: day.date, ...(day.honest ? { honest: { ...day.honest, focus: own.focus ?? own.seconds } } : {}) };
};

/** Null when there is nothing to show yet. */
export function recapOf(state: Playing, kind: RecapKind, playlistId: string | null = null): Recap | null {
  const { dailyStats, game, playlists } = state;
  const today = game.day;
  const all = Object.keys(dailyStats).sort();
  let from: string;
  let to: string;
  let heading: [string, string];
  let days: DailyWatchStats[];
  let playlist: Playlist | undefined;
  if (kind === 'playlist') {
    playlist = playlists.find((p) => p.id === playlistId);
    if (!playlist) return null;
    const { id } = playlist;
    days = all.flatMap((key) => onlyOf(dailyStats[key], id) ?? []);
    if (days.length === 0) return null;
    from = days[0].date;
    to = days[days.length - 1].date;
    const isDone = playlist.videos.length > 0 && playlist.videos.every((video) => video.completed);
    heading = isDone ? ['Playlist', 'finished!'] : ['Playlist in', 'progress'];
  } else {
    ({ from, to, heading } = span(kind, today));
    days = all.filter((key) => key >= from && key <= to).map((key) => dailyStats[key]);
  }
  const minutes = days.reduce((sum, day) => sum + minutesOf(day), 0);
  if (minutes < LEAST_MINUTES) return null;

  const until = to < today ? to : today;
  const allDays = daysBetween(from, until) + 1;
  const longest = Math.max(
    0,
    ...days.map((day) => (playlist ? Math.min(day.honest?.longest ?? 0, day.honest?.focus ?? 0) : (day.honest?.longest ?? 0)) / 60)
  );
  const stats = Object.fromEntries(days.map((day) => [day.date, day]));
  const best = days.reduce((found, day) => (minutesOf(day) > minutesOf(found) ? day : found));
  // A year begins with the month of its first study day, not with empty months
  const first = kind === 'year' ? `${days[0].date.slice(0, 8)}01` : from;
  const heat: HeatDay[] = Array.from({ length: Math.min(371, daysBetween(first, to) + 1) }, (_, i) => {
    const day = shiftDay(first, i);
    const own = minutesOf(stats[day]);
    return { day, minutes: own, level: day > today ? null : levelOf(own * 60) };
  });
  const times = new Map<string, number>();
  for (const day of days)
    for (const [id, own] of Object.entries(day.byPlaylist ?? {})) times.set(id, (times.get(id) ?? 0) + (own.focus ?? own.seconds) / 60);
  const top = [...times]
    .flatMap(([id, time]) => {
      const name = playlists.find((p) => p.id === id)?.name;
      return name && time >= 1 ? [{ name, minutes: time }] : [];
    })
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 3);
  // Time that the same lectures would have needed at normal speed
  const saved = days.reduce((sum, day) => sum + (day.seconds / 60) * Math.max(0, averageSpeed([day]) - 1), 0);
  const rating = ratingOn(game.history, until);
  return {
    kind,
    heading,
    when:
      from === to
        ? short(from, true)
        : `${short(from, kind === 'playlist' && from.slice(0, 4) !== to.slice(0, 4))} to ${short(kind === 'playlist' ? until : to, true)}`,
    minutes: Math.round(minutes),
    lectures: playlist ? playlist.videos.filter((video) => video.completed).length : days.reduce((sum, day) => sum + day.videosCompleted, 0),
    ...(playlist ? { ofLectures: playlist.videos.length, playlist: playlist.name, level: skillOf(playlist, dailyStats).level } : {}),
    days: days.filter((day) => day.seconds > 0).length,
    allDays,
    streak: calculateStreaks(stats, undefined, undefined, game.frozen).best,
    longest: Math.round(longest),
    bestDay: { day: best.date, minutes: Math.round(minutesOf(best)) },
    saved: Math.round(saved),
    rating: until === today ? game.rating : rating,
    change: (until === today ? game.rating : rating) - ratingOn(game.history, shiftDay(from, -1)),
    archetype: archetypeOf(days, longest, allDays),
    heat,
    top: playlist ? [] : top,
  };
}

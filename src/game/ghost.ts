import type { DailyWatchStats, PlayerAppState } from '../types/player';
import { shiftDay } from './calendar';
import { minutesOf } from './quests';

/** Honest minutes of a day until a time of the clock. Null when that day only knows its sum. */
export function minutesUntil(day: DailyWatchStats | undefined, now: Date): number | null {
  const hours = day?.honest?.hours;
  if (!hours) return null;
  const hour = now.getHours();
  const part = (now.getMinutes() * 60 + now.getSeconds()) / 3600;
  return hours.reduce((sum, minutes, i) => (i < hour ? sum + minutes : i === hour ? sum + minutes * part : sum), 0);
}

export interface Ghost {
  kind: 'yesterday' | 'best';
  day: string;
  /** All of its minutes, and those until this time of the clock (or null when nobody knows). */
  total: number;
  now: number | null;
}

const LEAST = 5;

/** The two runners of the race: yesterday, and the best day ever. */
export function ghostsOf(stats: PlayerAppState['dailyStats'], today: string, now: Date): Ghost[] {
  const ghost = (kind: Ghost['kind'], day: string): Ghost => {
    const total = minutesOf(stats[day]);
    const until = minutesUntil(stats[day], now);
    return { kind, day, total, now: until === null ? null : Math.min(total, until) };
  };
  const best = Object.keys(stats).reduce<string | null>(
    (found, key) => (key < today && (found === null || minutesOf(stats[key]) > minutesOf(stats[found])) ? key : found),
    null
  );
  const yesterday = shiftDay(today, -1);
  return [ghost('yesterday', yesterday), ...(best ? [ghost('best', best)] : [])].filter(({ total }) => total >= LEAST);
}

/** What to say about the race, and what would win it. */
export function raceText(mine: number, ghost: Ghost, next: { title: string; minutes: number } | null): string {
  const name = ghost.kind === 'best' ? 'your best day' : 'yesterday';
  if (mine > ghost.total) return ghost.kind === 'best' ? 'This is your best day ever. Keep the lead!' : 'You have beaten all of yesterday.';
  const now = ghost.now ?? ghost.total;
  const gap = Math.round(Math.abs(now - mine));
  const missing = Math.ceil(ghost.total - mine + 0.01);
  const lecture = next && next.minutes >= missing ? ` Finish "${next.title}" and you win the day.` : ` ${missing} more minutes win the day.`;
  if (mine >= now) return `${gap === 0 ? 'Side by side with' : `${gap} min ahead of`} ${name} at this time.${lecture}`;
  return `${gap} min behind ${name}${ghost.now === null ? '' : ' at this time'}.${lecture}`;
}

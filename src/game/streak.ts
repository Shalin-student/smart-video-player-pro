import { STREAK_MIN_SECONDS } from '../lib/storage';
import type { PlayerAppState } from '../types/player';
import { shiftDay } from './calendar';

/** The longest streak so far, and its last day. */
export function bestStreak(stats: PlayerAppState['dailyStats']): { days: number; until: string } | null {
  const good = Object.keys(stats)
    .filter((key) => stats[key].seconds >= STREAK_MIN_SECONDS)
    .sort();
  let best: { days: number; until: string } | null = null;
  let days = 0;
  good.forEach((key, i) => {
    days = i > 0 && good[i - 1] === shiftDay(key, -1) ? days + 1 : 1;
    if (!best || days > best.days) best = { days, until: key };
  });
  return best;
}

/** The bag has room for so many shields. */
export const MOST_SHIELDS = 5;

/**
 * The missed days that shields can save: all days since the last good one, but only when there are enough shields for
 * every one of them. Otherwise the streak ends anyway, and no shield is wasted.
 */
export function daysToFreeze(stats: PlayerAppState['dailyStats'], shields: number, frozen: readonly string[], today: string): string[] {
  const missed: string[] = [];
  const isSafe = (key: string) => (stats[key]?.seconds ?? 0) >= STREAK_MIN_SECONDS || frozen.includes(key);
  let day = shiftDay(today, -1);
  while (!isSafe(day)) {
    missed.push(day);
    if (missed.length > shields) return [];
    day = shiftDay(day, -1);
  }
  return missed.reverse();
}

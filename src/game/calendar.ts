import { parseLocalDateKey } from '../lib/playlistAnalytics';
import { toLocalDateKey } from '../utils/format';

/** The day before or after, as a key like `2027-01-31`. */
export function shiftDay(key: string, by: number): string {
  const date = parseLocalDateKey(key);
  return toLocalDateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + by));
}

/** The Monday of the week that a day belongs to. */
export function mondayOf(key: string): string {
  const day = parseLocalDateKey(key).getDay();
  return shiftDay(key, -((day + 6) % 7));
}

export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
export const monthOf = (key: string) => key.slice(0, 7);

/** Whole days from one key to another. */
export const daysBetween = (from: string, to: string) =>
  Math.round((parseLocalDateKey(to).getTime() - parseLocalDateKey(from).getTime()) / 86_400_000);

/** Numbers from 0 to 1 that look random, but are always the same for the same words. */
export function randomFrom(words: string): () => number {
  let seed = 2166136261;
  for (let i = 0; i < words.length; i++) seed = Math.imul(seed ^ words.charCodeAt(i), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

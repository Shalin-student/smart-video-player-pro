import type { PlayerAppState } from '../types/player';
import { daysBetween, mondayOf, randomFrom, shiftDay, weekDays } from './calendar';
import { minutesOf } from './quests';
import type { BossWeek } from './types';

/** What keeps people from studying. */
const NAMES = [
  'Lord Later',
  'Captain Scroll',
  'The Overthinker',
  'Sleepy Sofa',
  'Queen Tomorrow',
  'Baron Boredom',
  'The Reel Monster',
  'Doctor Doubt',
  'Madam Excuse',
  'Count Snooze',
  'The Tab Hydra',
  'General Panic',
  'The Snack Shark',
  'Professor Perfect',
  'The Gossip Goblin',
  'Duke Distraction',
];
/** What a really finished lecture hurts it in addition. */
const LECTURE_HIT = 10;
const LEAST_HP = 120;
const MOST_HP = 1800;

const weekNumber = (monday: string) => Math.floor(daysBetween('2024-01-01', monday) / 7);
export const bossName = (monday: string) => NAMES[((weekNumber(monday) % NAMES.length) + NAMES.length) % NAMES.length];

/** How it looks: always the same for one week. */
export function bossLook(monday: string): { eyes: number; horns: number; teeth: number; body: number; hue: number } {
  const random = randomFrom(`boss ${monday}`);
  const from = (n: number) => Math.floor(random() * n);
  return { eyes: 1 + from(3), horns: from(4), teeth: from(4), body: from(4), hue: from(5) };
}

type Days = PlayerAppState['dailyStats'];
const minutesIn = (stats: Days, monday: string) => weekDays(monday).reduce((sum, key) => sum + minutesOf(stats[key]), 0);

/** A new monster, a bit stronger than the student's last weeks. When the week has begun already, it is weaker. */
export function bossFor(stats: Days, day: string): BossWeek {
  const week = mondayOf(day);
  const past = [1, 2, 3, 4].map((ago) => minutesIn(stats, shiftDay(week, -7 * ago))).filter((minutes) => minutes > 0);
  const usual = past.length > 0 ? past.reduce((sum, minutes) => sum + minutes, 0) / past.length : 200;
  const left = (7 - daysBetween(week, day)) / 7;
  const before = minutesIn(stats, week) - minutesOf(stats[day]);
  const hp = Math.max(LEAST_HP, Math.min(MOST_HP, usual * 1.1)) * left + before;
  return { week, hp: Math.max(60, Math.round(hp / 10) * 10) };
}

/** The honest minutes of its week, and a bit more for each finished lecture. */
export function damageTo(boss: BossWeek, stats: Days): number {
  const lectures = weekDays(boss.week).reduce((sum, key) => sum + (stats[key]?.honest?.lectures ?? 0), 0);
  return Math.min(boss.hp, Math.floor(minutesIn(stats, boss.week)) + lectures * LECTURE_HIT);
}

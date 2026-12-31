import { computeCourseEtaAndTimeSaved } from '../lib/lectureIntelligence';
import { calculateStreaks } from '../lib/storage';
import type { PlayerAppState } from '../types/player';
import { formatDurationHuman } from '../utils/format';
import { minutesOf } from './quests';

export type MilestoneId = 'streak' | 'hours' | 'finished' | 'goal' | 'notes' | 'cards' | 'saved' | 'days' | 'courses' | 'quests' | 'bosses' | 'iron';

export interface Milestone {
  id: MilestoneId;
  title: string;
  about: string;
  /** 0: not yet, then 1, 2, 3 … without an end. */
  tier: number;
  now: string;
  next: string;
  /** How much of the way to the next step is done, from 0 to 1. */
  part: number;
}

const METALS = ['Not yet', 'Bronze', 'Silver', 'Gold', 'Diamond'];
/** After diamond come stars, and there is always one more. */
export const tierName = (tier: number) => METALS[tier] ?? `★${tier - METALS.length + 1}`;

const NICE = [1, 1.5, 2, 3, 4, 5, 6, 8];
/** Round numbers that never end: 10, 15, 20, 30, 40, 50, 60, 80, 100, 150 … */
const nice = (n: number) => NICE[n % NICE.length] * 10 ** (1 + Math.floor(n / NICE.length));

/** The steps of a milestone: the first ones by hand, then on and on. */
export function stepAt(head: readonly number[], n: number, scale = 1): number {
  if (n < head.length) return head[n];
  const last = head[head.length - 1] ?? 0;
  let k = 0;
  while (nice(k) * scale <= last) k += 1;
  return nice(k + n - head.length) * scale;
}

export function milestonesOf(state: PlayerAppState): Milestone[] {
  const { dailyStats, playlists, bookmarks, pdfQueue, flashcards, game, settings } = state;
  const days = Object.values(dailyStats);
  const videos = playlists.flatMap((playlist) => playlist.videos);
  const pages = videos.reduce((sum, video) => sum + (video.whiteboardPages?.length ?? 0), 0);

  const make = (
    id: MilestoneId,
    title: string,
    about: string,
    value: number,
    head: number[],
    text: (n: number) => string = (n) => n.toLocaleString('en-IN'),
    scale = 1
  ): Milestone => {
    // What was reached once stays, also when notes or playlists are deleted later
    let tier = game?.milestones[id] ?? 0;
    while (value >= stepAt(head, tier, scale)) tier += 1;
    const goal = stepAt(head, tier, scale);
    return { id, title, about, tier, now: text(value), next: text(goal), part: Math.max(0, Math.min(1, value / goal)) };
  };
  const inDays = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
  const inTime = (seconds: number) => formatDurationHuman(seconds);
  const HOUR = 3600;

  return [
    make(
      'hours',
      'Deep work',
      'Total study time',
      days.reduce((sum, day) => sum + minutesOf(day) * 60, 0),
      [HOUR, 5 * HOUR],
      inTime,
      HOUR
    ),
    make('finished', 'Finisher', 'Lectures watched to the end', videos.filter((video) => video.earned).length, [1, 5]),
    make('streak', 'On a roll', 'Your longest streak', calculateStreaks(dailyStats, undefined, undefined, game?.frozen).best, [3, 7, 14, 21], inDays),
    make(
      'goal',
      'Goal getter',
      'Days with your daily goal reached',
      days.filter((day) => day.seconds >= settings.dailyGoalMinutes * 60).length,
      [1, 5],
      inDays
    ),
    make('days', 'Regular', 'Days with study', days.filter((day) => day.seconds > 0).length, [1, 5], inDays),
    make('notes', 'Note taker', 'Notes, pictures and pages', bookmarks.length + pdfQueue.length + pages, [3]),
    make(
      'cards',
      'Good memory',
      'Reviewed flashcards',
      flashcards.reduce((sum, card) => sum + card.reviews, 0),
      [5]
    ),
    make(
      'saved',
      'Time saver',
      'Time won by watching faster',
      computeCourseEtaAndTimeSaved(playlists, dailyStats).timeSavedSeconds,
      [HOUR / 2, 2 * HOUR, 5 * HOUR],
      inTime,
      HOUR
    ),
    make(
      'courses',
      'Course champion',
      'Finished playlists',
      playlists.filter((playlist) => playlist.videos.length >= 3 && playlist.videos.every((video) => video.earned)).length,
      [1, 2, 3, 5, 8]
    ),
    make('quests', 'Quest hunter', 'Finished quests', game?.questsDone ?? 0, [1, 5]),
    make(
      'bosses',
      'Boss slayer',
      'Beaten bosses',
      Object.values(game?.medals ?? {}).reduce((sum, n) => sum + n, 0),
      [1, 3, 5]
    ),
    make('iron', 'Iron Focus', 'Pure Monk sessions in a row', game?.ironBest ?? 0, [2, 5]),
  ];
}

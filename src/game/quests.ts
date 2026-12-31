import { isFlashcardDue } from '../lib/spacedRepetition';
import type { DailyWatchStats, PlayerAppState, VideoItem } from '../types/player';
import { randomFrom, shiftDay } from './calendar';
import { coverage, HONEST_PART } from './honest';
import type { HonestDay, Quest, QuestDay, QuestKind } from './types';

/** Honest minutes of a day. Older days only know how long a lecture played. */
export const minutesOf = (day: DailyWatchStats | undefined) => (day?.honest?.focus ?? day?.seconds ?? 0) / 60;

/** How long this student usually studies: the mean of the last seven study days. */
export function paceOf(stats: PlayerAppState['dailyStats'], before: string): number {
  const days = Object.keys(stats)
    .filter((key) => key < before && minutesOf(stats[key]) >= 10)
    .sort()
    .slice(-7);
  return days.length === 0 ? 45 : days.reduce((sum, key) => sum + minutesOf(stats[key]), 0) / days.length;
}

const XP: Record<QuestKind, number> = {
  lecture: 250,
  lectures: 300,
  minutes: 200,
  notes: 150,
  reviews: 150,
  early: 250,
  ghost: 300,
  combo: 250,
  monk: 300,
};
export const BOX_LEAST = 200;
export const BOX_MOST = 1000;
/** Blocks for a combo of 2×. */
const DOUBLE = 4;

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value));
const toFive = (minutes: number) => Math.round(minutes / 5) * 5;

/** The lecture that comes next: in the open playlist, otherwise in the one that was used last. */
export function nextLecture(state: PlayerAppState): VideoItem | null {
  const open = state.playlists.find((playlist) => playlist.id === state.activePlaylistId);
  const others = state.playlists.filter((playlist) => playlist !== open).sort((a, b) => (b.lastWatchedAt ?? '').localeCompare(a.lastWatchedAt ?? ''));
  for (const playlist of open ? [open, ...others] : others) {
    const video = playlist.videos.find((v) => !v.completed);
    if (video) return video;
  }
  return null;
}

/** Three new quests for a day, made from the student's own library and pace. The same day always gives the same ones. */
export function questsFor(state: PlayerAppState, day: string, hour: number, who: string): QuestDay {
  const random = randomFrom(`${day} ${who}`);
  const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];
  const quest = (kind: QuestKind, goal: number, more: Partial<Quest> = {}): Quest => ({ kind, goal, xp: XP[kind], ...more });
  const pace = paceOf(state.dailyStats, day);
  const minutes = () => quest('minutes', clamp(toFive(pace * (0.9 + random() * 0.4)), 25, 240));

  const lecture = nextLecture(state);
  const fits = lecture !== null && lecture.duration < 150 * 60;
  const first = fits ? quest('lecture', 1, { videoId: lecture.id, title: lecture.title }) : minutes();

  const open = state.playlists.reduce((sum, playlist) => sum + playlist.videos.filter((v) => !v.completed).length, 0);
  const yesterday = minutesOf(state.dailyStats[shiftDay(day, -1)]);
  const second = pick([
    ...(first.kind === 'minutes' ? [] : [minutes, minutes]),
    ...(open >= 3 ? [() => quest('lectures', 2 + Math.floor(random() * 2))] : []),
    ...(pace >= 70 ? [() => quest('combo', DOUBLE)] : []),
    () => quest('monk', 25),
    ...(hour < 8 ? [() => quest('early', 25)] : []),
    ...(yesterday >= 20 && yesterday <= 300 ? [() => quest('ghost', Math.ceil(yesterday) + 1)] : []),
  ])();

  const due = state.flashcards.filter((card) => isFlashcardDue(card)).length;
  const third = pick([
    () => quest('notes', 2 + Math.floor(random() * 3)),
    ...(due >= 5 ? [() => quest('reviews', clamp(due, 5, 20)), () => quest('reviews', clamp(due, 5, 20))] : []),
  ])();
  return { day, list: [first, second, third] };
}

/** What a quest says. */
export function questText({ kind, goal, title }: Quest): string {
  const texts: Record<QuestKind, string> = {
    lecture: `Finish "${title ?? 'your next lecture'}"`,
    lectures: `Finish ${goal} lectures`,
    minutes: `Study ${goal} minutes`,
    notes: `Write or capture ${goal} notes`,
    reviews: `Review ${goal} flashcards`,
    early: `Study ${goal} minutes before 9 o'clock`,
    ghost: `Beat yesterday: ${goal} minutes`,
    combo: 'Reach the 2× combo',
    monk: `One pure Monk session of ${goal} minutes`,
  };
  return texts[kind];
}

const NOTHING: Pick<HonestDay, 'focus' | 'lectures' | 'notes' | 'reviews' | 'top' | 'monk' | 'hours'> = {
  focus: 0,
  lectures: 0,
  notes: 0,
  reviews: 0,
  top: 0,
  monk: 0,
  hours: [],
};

/** How far a quest is, in its own unit. */
export function questProgress(quest: Quest, state: PlayerAppState, day: string): number {
  if (quest.done) return quest.goal;
  const honest = state.dailyStats[day]?.honest ?? NOTHING;
  switch (quest.kind) {
    case 'lecture': {
      const video = state.playlists.flatMap((playlist) => playlist.videos).find((v) => v.id === quest.videoId);
      if (!video) return 0;
      return video.earned ? 1 : Math.min(0.99, coverage(video.seen, video.duration) / HONEST_PART);
    }
    case 'lectures':
      return Math.min(quest.goal, honest.lectures);
    case 'minutes':
    case 'ghost':
      return Math.min(quest.goal, honest.focus / 60);
    case 'notes':
      return Math.min(quest.goal, honest.notes);
    case 'reviews':
      return Math.min(quest.goal, honest.reviews);
    case 'early':
      return Math.min(
        quest.goal,
        honest.hours.slice(0, 9).reduce((sum, minutes) => sum + minutes, 0)
      );
    case 'combo':
      return Math.min(quest.goal, honest.top);
    case 'monk':
      return Math.min(quest.goal, honest.monk);
  }
}

/** The surprise in the box of a day. */
export const boxOf = (day: string, who: string) => {
  const part = randomFrom(`box ${day} ${who}`)();
  return Math.round((BOX_LEAST + part * part * (BOX_MOST - BOX_LEAST)) / 10) * 10;
};

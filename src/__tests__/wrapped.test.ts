import { describe, expect, it } from 'vitest';
import { bossArt, emblemOf, medalArt } from '../game/art';
import { shiftDay } from '../game/calendar';
import { Playing, startGame } from '../game/engine';
import { medalOf } from '../game/medals';
import { RANKS } from '../game/ranks';
import { archetypeOf, recapOf } from '../game/wrapped';
import { emptyDay } from '../game/xp';
import { createDefaultState } from '../lib/storage';
import type { DailyWatchStats, Playlist, VideoItem } from '../types/player';

const TODAY = '2026-12-30';

/** A day with study at some hours of the clock. */
const day = (
  key: string,
  hours: Record<number, number>,
  playlistId = 'maths',
  speed = 1.2,
  more: Partial<ReturnType<typeof emptyDay>> = {}
): DailyWatchStats => {
  const minutes = Object.values(hours).reduce((sum, n) => sum + n, 0);
  const part = { seconds: minutes * 60, focus: minutes * 60, videosCompleted: 1, sessions: 1, speedSum: speed, speedSamples: 1 };
  return {
    ...part,
    date: key,
    byPlaylist: { [playlistId]: part },
    honest: {
      ...emptyDay(),
      focus: minutes * 60,
      longest: Math.min(minutes, 50) * 60,
      hours: emptyDay().hours.map((_, i) => hours[i] ?? 0),
      ...more,
    },
  };
};
const video = (id: string, completed: boolean): VideoItem => ({
  id,
  title: id,
  folder: '',
  sourceType: 'local',
  src: '',
  duration: 3600,
  lastPosition: 0,
  completed,
  watchTime: 0,
  subtitleTracks: [],
  chapters: [],
  addedAt: '',
});
const playlist = (id: string, name: string, done = 1): Playlist => ({
  id,
  name,
  description: '',
  accentColor: '#000',
  createdAt: '',
  videos: [video(`${id}1`, done > 0), video(`${id}2`, done > 1)],
});
const played = (days: DailyWatchStats[], playlists = [playlist('maths', 'Maths'), playlist('english', 'English', 2)]): Playing =>
  startGame(
    { ...createDefaultState(), playlists, dailyStats: Object.fromEntries(days.map((d) => [d.date, d])) },
    new Date(2026, 11, 30, 20),
    'ABC234'
  );

describe('the numbers of a card', () => {
  const state = played([
    day('2026-11-20', { 9: 60 }, 'english'),
    day('2026-12-21', { 9: 50, 10: 50 }),
    day('2026-12-28', { 9: 55, 10: 30 }, 'english'),
    day('2026-12-29', { 9: 60, 18: 60 }),
    day(TODAY, { 9: 30 }),
  ]);

  it('are those of this week, from Monday to Sunday', () => {
    const week = recapOf(state, 'week')!;
    expect(week).toMatchObject({
      minutes: 235,
      lectures: 3,
      days: 3,
      allDays: 3,
      longest: 50,
      when: '28 Dec to 3 Jan 2027',
      heading: ['My study', 'week'],
    });
    expect(week.heat.map((d) => d.level)).toEqual([2, 3, 1, null, null, null, null]);
    expect(week.top).toEqual([
      { name: 'Maths', minutes: 150 },
      { name: 'English', minutes: 85 },
    ]);
    expect(week.change).toBeGreaterThan(0);
    expect(week.rating).toBe(state.game.rating);
    expect(week.saved).toBe(47);
    expect(week.bestDay).toEqual({ day: '2026-12-29', minutes: 120 });
  });

  it('are those of the month and of the year', () => {
    const month = recapOf(state, 'month')!;
    expect(month).toMatchObject({ minutes: 335, days: 4, heading: ['My', 'December'] });
    expect(month.heat).toHaveLength(31);
    const year = recapOf(state, 'year')!;
    expect(year.minutes).toBe(395);
    // It begins with the first month of study
    expect(year.heat[0].day).toBe('2026-11-01');
    expect(year.change).toBe(state.game.rating - 1000);
  });

  it('are those of one playlist', () => {
    const maths = recapOf(state, 'playlist', 'maths')!;
    expect(maths).toMatchObject({ minutes: 250, lectures: 1, ofLectures: 2, playlist: 'Maths', heading: ['Playlist in', 'progress'], top: [] });
    expect(maths.level).toBeGreaterThan(1);
    expect(recapOf(state, 'playlist', 'english')).toMatchObject({ minutes: 145, heading: ['Playlist', 'finished!'], when: '20 Nov to 28 Dec 2026' });
  });

  it('are not there without study', () => {
    expect(recapOf(state, 'playlist', 'nothing')).toBeNull();
    expect(recapOf(played([]), 'week')).toBeNull();
    expect(recapOf(played([day('2026-12-01', { 9: 60 })]), 'week')).toBeNull();
  });
});

describe('who learns like this', () => {
  const days = (hours: Record<number, number>, count = 6, speed = 1.2) =>
    Array.from({ length: count }, (_, i) => day(shiftDay(TODAY, -i), hours, 'maths', speed));
  const name = (list: DailyWatchStats[], longest = 40, allDays = 14) => archetypeOf(list, longest, allDays).name;

  it('comes from the hours of the clock and from habits', () => {
    expect(name(days({ 5: 40, 6: 30, 20: 20 }))).toBe('5 AM Monk');
    expect(name(days({ 23: 50, 0: 40, 15: 20 }))).toBe('Midnight Grinder');
    expect(name(days({ 10: 60, 11: 60 }), 118)).toBe('Marathon Mind');
    expect(name(days({ 10: 60 }, 6, 1.9))).toBe('Speed Runner');
    expect(name(days({ 10: 60 }, 7), 40, 7)).toBe('Steady Engine');
    expect(name(days({ 18: 60, 10: 20 }))).toBe('Evening Climber');
    expect(name(days({ 14: 60 }))).toBe('Afternoon Scholar');
    expect(name([day('2026-12-26', { 10: 90 }), day('2026-12-27', { 10: 90 })])).toBe('Weekend Warrior');
    expect(name([])).toBe('Rising Star');
  });
});

describe('drawings', () => {
  it('never leave their frame and have no broken numbers', () => {
    const all = [
      ...RANKS.map((rank) => emblemOf(rank.from)),
      emblemOf(3250),
      emblemOf(90_000),
      ...Array.from({ length: 60 }, (_, i) => bossArt(shiftDay('2026-12-28', 7 * i), (['fine', 'hurt', 'beaten'] as const)[i % 3])),
      ...Array.from({ length: 12 }, (_, i) => medalArt(medalOf(`2027-${String(i + 1).padStart(2, '0')}`, i % 6))),
    ];
    for (const { width, height, shapes } of all) {
      expect(shapes.length).toBeGreaterThanOrEqual(3);
      for (const { d } of shapes) {
        expect(d).toMatch(/^M/);
        expect(d).not.toMatch(/NaN|undefined|Infinity/);
        // The big letters are places, not distances
        for (const [, x, y] of d.matchAll(/[ML] ?(-?[\d.]+) *[ ,]? *(-?[\d.]+)/g)) {
          expect(Number(x)).toBeGreaterThanOrEqual(-2);
          expect(Number(x)).toBeLessThanOrEqual(width + 2);
          expect(Number(y)).toBeGreaterThanOrEqual(-2);
          expect(Number(y)).toBeLessThanOrEqual(height + 2);
        }
      }
    }
  });
});

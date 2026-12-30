import { describe, expect, it } from 'vitest';
import { DayStats, hardMoments, levelOf, monthDays, studyBadges, studyTrend, timeAxis, weekdayMeans, yearWeeks } from '../lib/studyStats';
import { Playlist } from '../types/player';

const MIN = 60;
const now = new Date(2027, 2, 10, 15); // Wednesday, 10 March 2027
const stats = (days: Record<string, number>): DayStats =>
  Object.fromEntries(
    Object.entries(days).map(([date, minutes]) => [
      date,
      { date, seconds: minutes * MIN, videosCompleted: 1, sessions: 1, speedSum: 0, speedSamples: 0 },
    ])
  );

describe('study days', () => {
  it('counts a day for the streak from 50 minutes on', () => {
    expect([0, 1, 50 * MIN - 1, 50 * MIN, 2 * 3600, 4 * 3600].map(levelOf)).toEqual([0, 1, 1, 2, 3, 4]);
  });

  it('shows a month from its first weekday on, without the days before the start and after today', () => {
    const month = monthDays(2027, 2, stats({ '2027-03-02': 90, '2027-03-08': 60, '2027-03-10': 20, '2027-03-12': 500 }), '2027-03-05', now);
    expect(month.findIndex((day) => day !== null)).toBe(1); // 1 March 2027 is a Monday
    const day = (n: number) => month.find((d) => d?.day === n)!;
    expect(month.filter(Boolean)).toHaveLength(31);
    expect(day(2)).toMatchObject({ before: true, seconds: 0, level: 0 });
    expect(day(5)).toMatchObject({ isStart: true, before: false });
    expect(day(8)).toMatchObject({ seconds: 60 * MIN, level: 2 });
    expect(day(10)).toMatchObject({ isToday: true, level: 1 });
    expect(day(12)).toMatchObject({ future: true, seconds: 0 });
  });

  it('shows 53 whole weeks that end with this one', () => {
    const weeks = yearWeeks(stats({ '2027-03-10': 60 }), null, now);
    expect(weeks).toHaveLength(53);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[52].map((day) => day.key)).toContain('2027-03-10');
    expect(weeks[52][3]).toMatchObject({ key: '2027-03-10', isToday: true, level: 2 });
    expect(new Set(weeks.flat().map((day) => day.key)).size).toBe(53 * 7);
  });
});

describe('charts', () => {
  const days = stats({ '2027-03-10': 30, '2027-03-07': 40, '2027-03-06': 50, '2027-02-25': 60, '2026-04-01': 70, '2026-03-31': 80 });
  const minutes = (range: 'days' | 'weeks' | 'months') => studyTrend(days, range, now).map((bar) => bar.seconds / MIN);

  it('adds up days, weeks from Sunday to Saturday, and months', () => {
    expect(minutes('days')).toEqual([60, 0, 0, 0, 0, 0, 0, 0, 0, 50, 40, 0, 0, 30]);
    expect(minutes('weeks').slice(-3)).toEqual([60, 50, 70]);
    expect(minutes('months')).toEqual([70, 0, 0, 0, 0, 0, 0, 0, 0, 0, 60, 120]);
  });

  it('takes the mean of a weekday only since the first study day', () => {
    const means = weekdayMeans(stats({ '2027-03-03': 60, '2027-03-10': 30 }), now).map((bar) => bar.seconds / MIN);
    expect(means).toEqual([0, 0, 0, 45, 0, 0, 0]);
    expect(weekdayMeans({}, now).every((bar) => bar.seconds === 0)).toBe(true);
  });

  it('has an axis with round numbers that reaches the highest bar', () => {
    for (const highest of [0, 200, 3000, 7300, 5 * 3600, 90 * 3600, 900 * 3600]) {
      const { max, ticks } = timeAxis(highest);
      expect(max).toBeGreaterThanOrEqual(highest);
      expect(ticks.length).toBeLessThanOrEqual(4);
      expect(ticks[ticks.length - 1]).toBe(max);
      expect(max % (5 * MIN)).toBe(0);
    }
  });
});

describe('what was hard and what was reached', () => {
  it('names the parts that were played again, the most repeated one first', () => {
    const lecture = (id: string, heatmapBuckets?: number[], duration = 1000) => ({ id, title: id, duration, heatmapBuckets });
    const playlist = {
      id: 'p',
      videos: [lecture('a', [0, 6, 0, 0]), lecture('b', [0, 0, 0, 10]), lecture('c', [2, 2, 2, 2]), lecture('d'), lecture('e', [9, 0], 0)],
    } as Playlist;
    expect(hardMoments([playlist])).toEqual([
      { playlistId: 'p', videoId: 'b', title: 'b', time: 750, times: 5 },
      { playlistId: 'p', videoId: 'a', title: 'a', time: 250, times: 3 },
    ]);
  });

  it('gives a badge exactly at its step and says what comes next', () => {
    const none = { bestStreak: 0, studySeconds: 0, finishedLectures: 0, goalDays: 0, notes: 0, savedSeconds: 0, studyDays: 0, coursePercent: 0 };
    const badge = (facts: Partial<typeof none>, id: string) => studyBadges({ ...none, ...facts }).find((b) => b.id === id)!;
    expect(studyBadges(none).every((b) => b.tier === 0 && b.percent === 0)).toBe(true);
    expect(badge({ bestStreak: 6 }, 'streak')).toMatchObject({ tier: 1, next: '7 days', percent: 85 });
    expect(badge({ bestStreak: 7 }, 'streak')).toMatchObject({ tier: 2, next: '21 days' });
    expect(badge({ coursePercent: 100 }, 'course')).toMatchObject({ tier: 4, next: null, percent: 100 });
  });
});

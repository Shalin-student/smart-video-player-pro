import { describe, expect, it } from 'vitest';
import { currentPlan, neededPerDay, planItem, spreadDays, unplannedLectures } from '../lib/studyPlan';
import { Playlist, StudyPlanItem, VideoItem } from '../types/player';

const lecture = (id: string, more: Partial<VideoItem> = {}) =>
  ({ id, title: `Lecture ${id}`, completed: false, lastPosition: 0, duration: 600, ...more }) as VideoItem;
const playlist = (videos: VideoItem[]) => ({ id: 'p', name: 'Maths', videos }) as Playlist;
const TODAY = '2027-03-10';
const everyDay = Array<boolean>(7).fill(true);
const noSunday = everyDay.map((_, day) => day !== 0);

describe('study plan', () => {
  it('shows what really happened with each lecture', () => {
    const course = playlist([
      lecture('done', { completed: true }),
      lecture('late'),
      lecture('begun', { lastPosition: 90 }),
      lecture('later'),
      lecture('moved'),
    ]);
    const item = (id: string, date: string, status: StudyPlanItem['status'] = 'scheduled') => ({ ...planItem(course, lecture(id), date), status });
    const plan = currentPlan(
      [
        item('done', '2027-03-01'),
        item('late', '2027-03-09'),
        item('begun', TODAY),
        item('later', '2027-03-11'),
        item('moved', '2027-03-20', 'missed'),
        item('deleted', TODAY),
      ],
      [course],
      TODAY
    );
    expect(plan.map((i) => [i.videoId, i.status])).toEqual([
      ['done', 'completed'],
      ['late', 'missed'],
      ['begun', 'in_progress'],
      ['later', 'scheduled'],
      ['moved', 'scheduled'],
    ]);
  });

  it('uses the new names of a renamed playlist and lecture', () => {
    const old = playlist([lecture('a')]);
    const plan = currentPlan(
      [planItem(old, old.videos[0], TODAY)],
      [{ ...old, name: 'Maths 2027', videos: [lecture('a', { title: 'Percentage' })] }],
      TODAY
    );
    expect(plan[0]).toMatchObject({ playlistName: 'Maths 2027', videoTitle: 'Percentage' });
  });

  it('spreads lectures over the study days only, also over the end of a month and a year', () => {
    expect(spreadDays(5, { start: '2026-12-31', perDay: 2, weekdays: everyDay })).toEqual([
      '2026-12-31',
      '2026-12-31',
      '2027-01-01',
      '2027-01-01',
      '2027-01-02',
    ]);
    // 27 February 2027 is a Saturday
    expect(spreadDays(3, { start: '2027-02-27', perDay: 1, weekdays: noSunday })).toEqual(['2027-02-27', '2027-03-01', '2027-03-02']);
    expect(spreadDays(3, { start: TODAY, perDay: 1, weekdays: Array<boolean>(7).fill(false) })).toEqual([]);
  });

  it('works out how many lectures a day are needed, and the spread then ends in time', () => {
    const end = '2027-03-31';
    for (const count of [1, 20, 86]) {
      const perDay = neededPerDay(count, TODAY, end, noSunday);
      const days = spreadDays(count, { start: TODAY, perDay, weekdays: noSunday });
      expect(days).toHaveLength(count);
      expect(days[count - 1] <= end).toBe(true);
    }
    expect(neededPerDay(10, TODAY, '2027-03-01', everyDay)).toBe(0);
  });

  it('offers only lectures that are open and not planned yet', () => {
    const course = playlist([lecture('done', { completed: true }), lecture('planned'), lecture('missed'), lecture('free')]);
    const plan = [planItem(course, lecture('planned'), '2027-03-12'), planItem(course, lecture('missed'), '2027-03-02')];
    expect(unplannedLectures(course, plan, TODAY).map((v) => v.id)).toEqual(['missed', 'free']);
  });
});

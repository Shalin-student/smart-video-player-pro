import { describe, expect, it } from 'vitest';
import { applyProgress, toggleComplete } from '../app/lectures';
import { badgeOf } from '../game/badges';
import { bossFor, bossName, damageTo } from '../game/boss';
import { daysBetween, mondayOf, shiftDay } from '../game/calendar';
import {
  balanceOf,
  marked,
  monkEnded,
  noted,
  openBox,
  openDay,
  Playing,
  readNews,
  recordsOf,
  reviewed,
  startGame,
  studied,
  withoutHistory,
  xpOf,
} from '../game/engine';
import { myself, readCode, withFriend, writeCode } from '../game/friends';
import { ghostsOf, minutesUntil, raceText } from '../game/ghost';
import { addStretches, coverage, HonestWatch, qualityOf } from '../game/honest';
import { isOnSale, ITEMS } from '../game/items';
import { medalOf, shelfOf } from '../game/medals';
import { milestonesOf, stepAt, tierName } from '../game/milestones';
import { boxOf, questProgress, questsFor, questText } from '../game/quests';
import { ERAS, rankAt, RANKS } from '../game/ranks';
import { afterMissedDays, bonusFor, gainFor, kFactor, lecturesTo, START_RATING, strengthOf, winChance } from '../game/rating';
import { readGame, readSeen } from '../game/read';
import { buy, wear, whyNot } from '../game/shop';
import { pointsForLevel, skillAt, skillOf } from '../game/skills';
import { daysToFreeze } from '../game/streak';
import type { GameState } from '../game/types';
import { multiplierOf, toNextStep } from '../game/xp';
import { buildCandidateState, createBackupFile, parseBackupText } from '../lib/backup';
import { onlyPlaybackChanged } from '../lib/liveProgress';
import { calculateStreaks, createDefaultState } from '../lib/storage';
import type { DailyWatchStats, PlayerAppState, Playlist, VideoItem } from '../types/player';
import { toLocalDateKey } from '../utils/format';

const HOUR = 3600;
/** Wednesday, 30 December 2026, at some time of the clock. */
const at = (hour: number, minute = 0, day = '2026-12-30') => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute);
};
const TODAY = '2026-12-30';

const lecture = (id: string, patch: Partial<VideoItem> = {}): VideoItem => ({
  id,
  title: `Lecture ${id}`,
  folder: 'SSC',
  sourceType: 'local',
  src: '',
  duration: HOUR,
  lastPosition: 0,
  completed: false,
  watchTime: 0,
  subtitleTracks: [],
  chapters: [],
  addedAt: '2026-12-01',
  ...patch,
});
const playlist = (id: string, videos: VideoItem[]): Playlist => ({
  id,
  name: id,
  description: '',
  accentColor: '#000',
  createdAt: '2026-12-01',
  videos,
});
const day = (key: string, minutes: number, videosCompleted = 0): DailyWatchStats => ({
  date: key,
  seconds: minutes * 60,
  videosCompleted,
  sessions: 1,
  speedSum: 1,
  speedSamples: 1,
  byPlaylist: { maths: { seconds: minutes * 60, videosCompleted, sessions: 1, speedSum: 1, speedSamples: 1 } },
});
const library = (patch: Partial<PlayerAppState> = {}): PlayerAppState => ({
  ...createDefaultState(),
  playlists: [
    playlist(
      'maths',
      ['a', 'b', 'c', 'd'].map((id) => lecture(id))
    ),
  ],
  activePlaylistId: 'maths',
  activeVideoId: 'a',
  ...patch,
});
const start = (patch: Partial<PlayerAppState> = {}, now = at(10)) => startGame(library(patch), now, 'ABC234');
const video = (state: PlayerAppState, id: string) => state.playlists.flatMap((p) => p.videos).find((v) => v.id === id)!;
const honest = (state: Playing) => state.dailyStats[state.game.day]!.honest!;
const kinds = (state: Playing) => state.game.news.map((news) => news.kind);

/** Watches a part of a lecture like the player reports it: every five seconds. */
function watch(state: PlayerAppState, videoId: string, from: number, to: number, begin: Date, speed = 1): { state: Playing; end: Date } {
  let next = state;
  let now = begin.getTime();
  for (let time = from; time < to; time += 5 * speed) {
    now += 5000;
    const position = Math.min(to, time + 5 * speed);
    const progress = {
      videoId,
      position,
      duration: video(next, videoId).duration,
      watched: 5,
      speed,
      focus: 5,
      stretches: [[time, position]] as [number, number][],
    };
    next = studied(applyProgress(next, progress, toLocalDateKey(new Date(now))), progress, new Date(now));
  }
  return { state: next as Playing, end: new Date(now) };
}

describe('rating', () => {
  it('follows the formula of Elo', () => {
    expect(winChance(1500, 1500)).toBe(0.5);
    expect(winChance(1500, 1900)).toBeCloseTo(1 / 11, 6);
    expect(winChance(1500, 1700) + winChance(1700, 1500)).toBeCloseTo(1, 10);
    // A lecture of three hours is as strong as the student, whoever he is
    expect(strengthOf(180, 1234)).toBe(1234);
    expect(strengthOf(60, 1500)).toBeLessThan(1500);
    expect(gainFor(1500, 180)).toBe(Math.round(kFactor(1500) / 2));
  });

  it('gives more for longer lectures, and about the same for the same time in shorter ones', () => {
    const gains = [5, 20, 60, 120, 180].map((minutes) => gainFor(1500, minutes));
    expect([...gains].sort((a, b) => a - b)).toEqual(gains);
    const six = 6 * gainFor(1500, 20);
    expect(six / gainFor(1500, 120)).toBeLessThan(1.6);
    expect(gainFor(1500, 60, 0.4)).toBeLessThan(gainFor(1500, 60));
  });

  it('never stops growing', () => {
    for (const rating of [1000, 3000, 9000, 50_000]) expect(gainFor(rating, 60)).toBeGreaterThanOrEqual(4);
    expect(gainFor(1_000_000, 1)).toBeGreaterThanOrEqual(1);
  });

  it('loses a little for missed days, but never a rank', () => {
    expect(afterMissedDays(1500, 1500, 0)).toBe(1500);
    expect(afterMissedDays(1500, 1500, 1)).toBe(1496);
    expect(afterMissedDays(1500, 1500, 7)).toBe(afterMissedDays(1500, 1500, 60));
    expect(afterMissedDays(1405, 1410, 7)).toBe(1400);
    // The best rank was Shilpi
    expect(afterMissedDays(1705, 1800, 3)).toBe(1700);
    // A beginner loses no more than others, and never more than he has
    expect(afterMissedDays(200, 200, 1)).toBe(184);
    expect(afterMissedDays(20, 20, 7)).toBe(0);
  });
});

describe('ranks', () => {
  /** The list of the student, word for word. */
  const LIST: [string, string, string, number, number][] = [
    ['Jigyasu', 'जिज्ञासु', 'The Curious Seeker', 0, 799],
    ['Pathik', 'पथिक', 'The Pathfinder', 800, 949],
    ['Shishya', 'शिष्य', 'The Apprentice', 950, 1099],
    ['Abhyasi', 'अभ्यासी', 'The Consistent Practitioner', 1100, 1249],
    ['Ekagra', 'एकाग्र', 'The Focused One', 1250, 1399],
    ['Sadhak', 'साधक', 'The Devoted Pursuer', 1400, 1549],
    ['Daksh', 'दक्ष', 'The Skilled One', 1550, 1699],
    ['Shilpi', 'शिल्पी', 'The Artisan', 1700, 1849],
    ['Anveshak', 'अन्वेषक', 'The Discoverer', 1850, 1999],
    ['Parkhi', 'पारखी', 'The Discerning Mind', 2000, 2199],
    ['Manishi', 'मनीषी', 'The Deep Thinker', 2200, 2399],
    ['Visharad', 'विशारद', 'The Expert', 2400, 2599],
    ['Chanakya', 'चाणक्य', 'The Grand Strategist', 2600, 2799],
    ['Acharya', 'आचार्य', 'The Master Teacher', 2800, 3049],
    ['Praneta', 'प्रणेता', 'The Pioneer', 3050, 3299],
    ['Dhurandhar', 'धुरंधर', 'The Formidable Master', 3300, 3599],
    ['Diggaj', 'दिग्गज', 'The Titan', 3600, 3999],
    ['Maharathi', 'महारथी', 'The Ultimate Master', 4000, 4399],
  ];

  it('are the eighteen of the list, three in each era', () => {
    LIST.forEach(([name, hindi, about, from, to], i) => {
      for (const rating of [from, to]) expect(rankAt(rating)).toMatchObject({ name, title: name, hindi, about, star: 0, era: Math.floor(i / 3) });
      expect(rankAt(from).ahead!.at).toBe(to + 1);
    });
    expect(ERAS.map((era) => era.name)).toEqual([
      'The Awakening',
      'The Discipline',
      'The Rise',
      'The Intellect',
      'The Mastery',
      'The Legends',
      'Beyond Mastery',
    ]);
  });

  it('go on with the stars of ANANTA, then Chakravarti, and end with GOD at 10,000', () => {
    const titles = [4400, 4799, 4800, 5200, 5600, 6000, 6399, 6400, 9599, 9600, 9999, 10_000, 10_500, 1_000_000];
    expect(titles.map((rating) => rankAt(rating).title)).toEqual([
      'ANANTA ★1',
      'ANANTA ★1',
      'ANANTA ★2',
      'ANANTA ★3',
      'ANANTA ★4',
      'ANANTA ★5',
      'ANANTA ★5',
      'ANANTA ★6',
      'ANANTA ★13',
      'Chakravarti',
      'Chakravarti',
      'GOD',
      'GOD',
      'GOD',
    ]);
    expect(rankAt(9599).ahead).toMatchObject({ at: 9600, name: 'Chakravarti' });
    expect(rankAt(9999).ahead).toMatchObject({ step: 10_000, stepName: 'GOD', name: 'GOD' });
  });

  it('have nothing above GOD: no star, no step and no next one', () => {
    for (const rating of [10_000, 10_499, 25_000]) expect(rankAt(rating)).toMatchObject({ full: 'GOD', star: 0, step: 0, ahead: null, part: 1 });
    expect(RANKS.at(-1)!.starEvery).toBeUndefined();
  });

  it('have three steps, so the next one is never far away', () => {
    expect(rankAt(1400)).toMatchObject({ step: 1, full: 'Sadhak I', ahead: { step: 1450, stepName: 'Sadhak II' }, part: 0 });
    expect(rankAt(1475)).toMatchObject({ step: 2, ahead: { step: 1500 }, part: 0.5 });
    expect(rankAt(1549)).toMatchObject({ step: 3, full: 'Sadhak III', ahead: { step: 1550, stepName: 'Daksh' } });
    // Everybody begins at 0, on the first step of the first rank
    expect(rankAt(START_RATING)).toMatchObject({ full: 'Jigyasu I', ahead: { step: 267, at: 800 }, part: 0 });
    expect(START_RATING).toBe(0);
    let steps = 0;
    let at = START_RATING;
    for (let { ahead } = rankAt(at); ahead; { ahead } = rankAt(at), steps++) {
      expect(ahead.step).toBeGreaterThan(at);
      expect(ahead.step - at).toBeLessThanOrEqual(at < 800 ? 267 : 167);
      at = ahead.step;
    }
    expect(at).toBe(10_000);
    expect(steps).toBeGreaterThan(90);
  });

  it('come fast at the start, and never stop coming', () => {
    const study = (hours: number) => {
      const reached: Record<string, number> = {};
      let [rating, wait, longest] = [START_RATING, 0, 0];
      for (let day = 1; !reached.god && day < 1000; day++) {
        const before = rankAt(rating).full;
        for (let lecture = 0; lecture < hours; lecture++) rating += gainFor(rating, 60, 0.95);
        // Two quests a day
        rating += 2 * bonusFor(rating, 1 / 20);
        wait = rankAt(rating).full === before ? wait + 1 : 0;
        longest = Math.max(longest, wait);
        for (const { id, from } of RANKS) if (rating >= from) reached[id] ??= day;
      }
      return { reached, longest };
    };
    expect(lecturesTo(START_RATING, 267, 60)).toBe(1);
    expect(lecturesTo(START_RATING, 800, 45)).toBeLessThanOrEqual(5);
    const five = study(5);
    expect(five.reached.shishya).toBeLessThanOrEqual(2);
    expect(five.reached.parkhi).toBeLessThanOrEqual(16);
    expect(five.reached.god).toBeGreaterThan(200);
    expect(five.reached.god).toBeLessThan(300);
    expect(five.longest).toBeLessThan(10);
    expect(study(8).reached.god).toBeGreaterThan(130);
  });

  it('can all be read: black letters on every colour', () => {
    for (const { color } of RANKS) expect(contrast(color, '#0a0a0a')).toBeGreaterThan(4.5);
  });

  it('have a badge picture each', () => {
    for (const { id } of RANKS) expect(badgeOf(id), id).toMatch(/\.webp/);
  });
});

describe('honest watching', () => {
  const run = (watcher: HonestWatch, from: number, seconds: number, speed = 1) => {
    for (let i = 0; i <= seconds * 4; i++) watcher.tick(from + (i / 4) * speed, speed, i === 0 ? 0 : 250);
  };

  it('knows which parts were watched', () => {
    const watcher = new HonestWatch();
    watcher.open();
    run(watcher, 0, 60);
    run(watcher, 300, 60, 2);
    const { focus, stretches } = watcher.take();
    expect(focus).toBeCloseTo(120, 0);
    expect(addStretches([], stretches)).toEqual([
      [0, 60],
      [300, 420],
    ]);
    expect(watcher.take()).toEqual({ focus: 0, stretches: [] });
  });

  it('gives nothing for jumping through a lecture to its end', () => {
    const watcher = new HonestWatch();
    watcher.open();
    // Every quarter of a second, 30 seconds further
    for (let i = 0; i < 120; i++) watcher.tick(i * 30, 1, i === 0 ? 0 : 250);
    expect(watcher.take()).toEqual({ focus: 0, stretches: [] });
  });

  it('counts no time when nobody is there, but remembers what was played', () => {
    let there = true;
    const watcher = new HonestWatch(() => there);
    watcher.open();
    run(watcher, 0, 10);
    there = false;
    run(watcher, 10, 50);
    const { focus, stretches } = watcher.take();
    expect(focus).toBeCloseTo(10, 0);
    expect(coverage(addStretches([], stretches), 60)).toBe(1);
  });

  it('counts a loop only three times', () => {
    const watcher = new HonestWatch();
    watcher.open();
    for (let round = 0; round < 60; round++) run(watcher, 100, 9);
    expect(watcher.take().focus).toBeLessThan(45);
  });

  it('keeps the list of parts short and in order', () => {
    expect(
      addStretches(
        [[10, 20]],
        [
          [15, 30],
          [32, 40],
          [100, 110],
          [50, 40],
        ]
      )
    ).toEqual([
      [10, 40],
      [100, 110],
    ]);
    const many = addStretches(
      [],
      Array.from({ length: 200 }, (_, i) => [i * 10, i * 10 + 5] as [number, number])
    );
    expect(many.length).toBeLessThanOrEqual(40);
    expect(many.every(([from, to], i) => to > from && (i === 0 || from > many[i - 1][1]))).toBe(true);
    expect(
      coverage(
        [
          [0, 50],
          [90, 200],
        ],
        100
      )
    ).toBeCloseTo(0.6, 6);
    expect(coverage(undefined, 100)).toBe(0);
  });

  it('a lecture that only raced by is worth less', () => {
    expect(qualityOf(1, HOUR, HOUR)).toBe(1);
    expect(qualityOf(1, HOUR / 2, HOUR)).toBe(1);
    expect(qualityOf(1, HOUR / 4, HOUR)).toBeCloseTo(0.625, 3);
  });
});

describe('a finished lecture', () => {
  it('gives rating and points once, when it was really watched', () => {
    const { state } = watch(start(), 'a', 0, HOUR, at(10));
    expect(video(state, 'a')).toMatchObject({ completed: true, earned: true });
    expect(state.game.rating).toBeGreaterThan(START_RATING + 15);
    expect(kinds(state)).toContain('gain');
    expect(honest(state)).toMatchObject({ lectures: 1 });
    expect(xpOf(state)).toBeGreaterThan(700);
    // Again from the start: study time counts, the lecture itself does not
    const again = watch(state, 'a', 0, HOUR, at(12)).state;
    expect(honest(again).lectures).toBe(1);
  });

  it('gives nothing when somebody jumps to the end', () => {
    const state = start();
    const jumped = {
      videoId: 'a',
      position: HOUR - 5,
      duration: HOUR,
      watched: 5,
      speed: 1,
      focus: 5,
      stretches: [[HOUR - 10, HOUR - 5]] as [number, number][],
    };
    const next = studied(applyProgress(state, jumped, TODAY), jumped, at(10, 1));
    expect(video(next, 'a').completed).toBe(true);
    expect(video(next, 'a').earned).toBeUndefined();
    expect(next.game.rating).toBe(START_RATING);
  });

  it('gives nothing when it is only ticked off, and pays as soon as it is really watched', () => {
    let state = marked(toggleComplete(start(), 'a', TODAY), 'a', at(10));
    expect(state.game.rating).toBe(START_RATING);
    for (let i = 0; i < 6; i++) state = marked(toggleComplete(state, 'a', TODAY), 'a', at(10));
    expect(state.game.rating).toBe(START_RATING);
    expect(xpOf(state)).toBe(0);
    state = watch(toggleComplete(watch(state, 'a', 0, 0.5 * HOUR, at(11)).state, 'a', TODAY), 'a', 0.5 * HOUR, 0.81 * HOUR, at(12)).state;
    if (!video(state, 'a').completed) state = marked(toggleComplete(state, 'a', TODAY), 'a', at(13));
    expect(video(state, 'a').earned).toBe(true);
    expect(state.game.rating).toBeGreaterThan(START_RATING);
  });

  it('only changes small notes while a lecture plays, so nothing large is saved', () => {
    const before = watch(start(), 'a', 0, 300, at(10)).state;
    const after = watch(before, 'a', 300, 600, at(10, 5)).state;
    expect(after.game).toBe(before.game);
    expect(onlyPlaybackChanged(before, after)).toBe(true);
  });

  it('makes a playlist with all lectures finished a record', () => {
    let state: Playing = start({
      playlists: [
        playlist(
          'maths',
          ['a', 'b', 'c'].map((id) => lecture(id, { duration: 300 }))
        ),
      ],
    });
    ['a', 'b', 'c'].forEach((id, i) => (state = watch(state, id, 0, 300, at(10, i * 6)).state));
    expect(state.game.records.playlist).toMatchObject({ value: 1, name: 'maths' });
    expect(state.game.news.some((news) => news.title.includes('Playlist finished'))).toBe(true);
  });
});

describe('points and combo', () => {
  it('grow with every focus block, up to three times', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 40].map(multiplierOf)).toEqual([1, 1, 1.5, 1.5, 2, 2, 3, 3]);
    expect(toNextStep(3)).toEqual({ blocks: 1, times: 2 });
    expect(toNextStep(6)).toBeNull();
    const { state } = watch(start({ playlists: [playlist('maths', [lecture('a', { duration: 4 * HOUR })])] }), 'a', 0, 2 * HOUR, at(10));
    expect(honest(state).combo).toBe(4);
    // 50 minutes at 1×, 50 at 1.5×, 20 at 2×
    expect(honest(state).xp).toBeGreaterThan(1600);
    expect(honest(state).xp).toBeLessThan(2100);
    expect(honest(state).longest).toBeCloseTo(2 * HOUR, -1);
  });

  it('a short pause belongs to the stretch, an hour without study ends the combo', () => {
    const long = start({ playlists: [playlist('maths', [lecture('a', { duration: 4 * HOUR })])] });
    const first = watch(long, 'a', 0, 1800, at(10));
    const second = watch(first.state, 'a', 1800, 2400, new Date(first.end.getTime() + 4 * 60_000));
    expect(honest(second.state).run).toBeCloseTo(2400, 0);
    const third = watch(second.state, 'a', 2400, 2700, new Date(second.end.getTime() + 20 * 60_000));
    expect(honest(third.state)).toMatchObject({ run: 300, combo: 1 });
    const fourth = watch(third.state, 'a', 2700, 3000, new Date(third.end.getTime() + 70 * 60_000));
    expect(honest(fourth.state)).toMatchObject({ combo: 0, top: 1 });
  });

  it('knows the hours of the day, and notes and reviews only count so often', () => {
    let state = watch(start(), 'a', 0, 1200, at(10, 50)).state;
    expect(honest(state).hours[10]).toBeCloseTo(10, 0);
    expect(honest(state).hours[11]).toBeCloseTo(10, 0);
    const before = xpOf(state);
    for (let i = 0; i < 30; i++) state = noted(state, 1, at(12));
    expect(honest(state).notes).toBe(30);
    expect(xpOf(state) - before).toBeLessThanOrEqual(150 + 450);
    for (let i = 0; i < 200; i++) state = reviewed(state, at(12));
    expect(honest(state).reviews).toBe(200);
  });

  it('a pure Monk session counts double and makes the iron streak longer', () => {
    const state = watch(start(), 'a', 0, 1500, at(10)).state;
    const pure = monkEnded(state, 25, true, at(10, 26));
    expect(xpOf(pure) - xpOf(state)).toBeGreaterThanOrEqual(250);
    expect(pure.game).toMatchObject({ iron: 1, ironBest: 1 });
    expect(pure.game.rating).toBeGreaterThan(state.game.rating);
    const second = monkEnded(pure, 25, true, at(11));
    const broken = monkEnded(second, 25, false, at(12));
    expect(broken.game).toMatchObject({ iron: 0, ironBest: 2, rating: second.game.rating });
    expect(xpOf(broken)).toBe(xpOf(second));
  });
});

describe('quests', () => {
  it('are three new ones every day, from the own library, and the same all day long', () => {
    const state = start();
    const quests = questsFor(state, TODAY, 10, 'ABC234');
    expect(quests).toEqual(questsFor(state, TODAY, 10, 'ABC234'));
    expect(quests.list).toHaveLength(3);
    expect(quests.list[0]).toMatchObject({ kind: 'lecture', videoId: 'a' });
    const month = Array.from({ length: 30 }, (_, i) => questsFor(state, shiftDay(TODAY, i), 10, 'ABC234').list.map(questText).join(' | '));
    expect(new Set(month).size).toBeGreaterThan(12);
    for (const quest of month.flatMap(() => quests.list)) expect(questText(quest)).not.toMatch(/undefined|NaN/);
    // Without a library there are quests too
    expect(questsFor(createDefaultState(), TODAY, 10, 'x').list.every((quest) => quest.goal > 0)).toBe(true);
  });

  it('are done by themselves, and all three open a box once', () => {
    const quests: GameState['quests'] = {
      day: TODAY,
      list: [
        { kind: 'minutes', goal: 10, xp: 200 },
        { kind: 'notes', goal: 2, xp: 150 },
        { kind: 'reviews', goal: 1, xp: 150 },
      ],
    };
    const begin = start();
    let state: Playing = { ...begin, game: { ...begin.game, quests } };
    expect(questProgress(quests.list[0], state, TODAY)).toBe(0);
    state = watch(state, 'a', 0, 700, at(10)).state;
    expect(state.game.quests.list.map((quest) => quest.done)).toEqual([true, undefined, undefined]);
    state = noted(state, 2, at(11));
    expect(openBox(state, at(11)).game.quests.box).toBeUndefined();
    state = reviewed(state, at(11));
    expect(state.game.quests.box).toBe('ready');
    expect(state.game.questsDone).toBe(3);
    const open = openBox(state, at(11));
    expect(xpOf(open) - xpOf(state)).toBe(boxOf(TODAY, 'ABC234'));
    expect(openBox(open, at(11))).toBe(open);
    for (let i = 0; i < 60; i++) {
      const box = boxOf(shiftDay(TODAY, i), 'ABC234');
      expect(box).toBeGreaterThanOrEqual(200);
      expect(box).toBeLessThanOrEqual(1000);
    }
  });

  it('change at midnight, while the points of the old day stay', () => {
    const { state } = watch(start(), 'a', 0, 1200, at(23, 30));
    const before = xpOf(state);
    const next = openDay(state, at(0, 1, '2026-12-31'));
    expect(next.game.day).toBe('2026-12-31');
    expect(next.game.quests.day).toBe('2026-12-31');
    expect(next.game.quests.list.every((quest) => !quest.done)).toBe(true);
    // Only new milestones are added
    const milestones = next.game.news.filter((news) => news.kind === 'milestone' && !state.game.news.includes(news));
    expect(xpOf(next)).toBe(before + milestones.reduce((sum, news) => sum + news.xp!, 0));
    expect(openDay(next, at(9, 0, '2026-12-31'))).toBe(next);
    // A clock that was set back changes nothing
    expect(openDay(next, at(9))).toBe(next);
  });
});

describe('boss and medals', () => {
  it('comes every Monday, gets weaker with every honest minute, and gives a shield and a medal', () => {
    expect(mondayOf('2026-12-30')).toBe('2026-12-28');
    expect(mondayOf('2027-01-03')).toBe('2026-12-28');
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
    const begin = start({ playlists: [playlist('maths', [lecture('a', { duration: 5 * HOUR })])] });
    const { boss } = begin.game;
    expect(boss.week).toBe('2026-12-28');
    expect(bossName(boss.week).length).toBeGreaterThan(3);
    const half = watch(begin, 'a', 0, 1800, at(10)).state;
    expect(damageTo(boss, half.dailyStats)).toBeCloseTo(30, -1);
    const won = watch(half, 'a', 1800, (boss.hp + 5) * 60, at(10, 30)).state;
    expect(won.game.boss.beaten).toBe(TODAY);
    expect(won.game.shields).toBe(begin.game.shields + 1);
    expect(won.game.medals).toEqual({ '2026-12': 1 });
    expect(kinds(won)).toEqual(expect.arrayContaining(['boss', 'medal']));
    // It is beaten only once
    expect(watch(won, 'a', 4 * HOUR, 4 * HOUR + 600, at(18)).state.game.shields).toBe(won.game.shields);
    const nextWeek = openDay(won, at(8, 0, '2027-01-04'));
    expect(nextWeek.game.boss).toMatchObject({ week: '2027-01-04' });
    expect(nextWeek.game.boss.beaten).toBeUndefined();
  });

  it('is as strong as the student, and weaker when the week has begun', () => {
    const weeks = Object.fromEntries([1, 2, 3, 4].map((ago) => [shiftDay('2026-12-29', -7 * ago), day(shiftDay('2026-12-29', -7 * ago), 600)]));
    const state = library({ dailyStats: weeks });
    expect(bossFor(state.dailyStats, '2026-12-28').hp).toBe(660);
    expect(bossFor(state.dailyStats, '2027-01-02').hp).toBeLessThan(250);
    expect(bossFor({}, '2026-12-28').hp).toBeGreaterThanOrEqual(120);
  });

  it('medals of a month stay on the shelf', () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => medalOf('2027-01', n).metal)).toEqual(['Not yet', 'Bronze', 'Silver', 'Gold', 'Diamond', 'Diamond']);
    const shelf = shelfOf({ '2026-03': 2 }, TODAY);
    expect(shelf[0]).toMatchObject({ month: '2026-12', name: 'December 2026', tier: 0 });
    expect(shelf[shelf.length - 1]).toMatchObject({ month: '2026-03', metal: 'Silver' });
    expect(shelfOf({}, TODAY)).toHaveLength(6);
  });
});

describe('streak and shields', () => {
  const days = (...ago: number[]) => Object.fromEntries(ago.map((n) => [shiftDay(TODAY, -n), day(shiftDay(TODAY, -n), 60)]));

  it('a shield saves a missed day and is used up', () => {
    const stats = days(2, 3, 4, 5);
    expect(daysToFreeze(stats, 1, [], TODAY)).toEqual(['2026-12-29']);
    const yesterday = startGame(library({ dailyStats: stats }), at(10, 0, '2026-12-28'), 'ABC234');
    const next = openDay(yesterday, at(10));
    expect(next.game).toMatchObject({ shields: 0, frozen: ['2026-12-29'] });
    expect(kinds(next)).toContain('shield');
    expect(calculateStreaks(next.dailyStats, undefined, at(10), next.game.frozen)).toMatchObject({ current: 4, best: 4 });
    expect(calculateStreaks(next.dailyStats, undefined, at(10)).current).toBe(0);
    // The next day of study goes on with the row, the frozen day itself does not count
    const later = { ...next.dailyStats, [TODAY]: day(TODAY, 60) };
    expect(calculateStreaks(later, undefined, at(20), next.game.frozen)).toMatchObject({ current: 5, best: 5 });
  });

  it('wastes no shield when there are too few, or when there is no streak', () => {
    expect(daysToFreeze(days(4, 5, 6), 2, [], TODAY)).toEqual([]);
    expect(daysToFreeze(days(3, 4, 5), 2, [], TODAY)).toEqual(['2026-12-28', '2026-12-29']);
    expect(daysToFreeze({}, 5, [], TODAY)).toEqual([]);
    expect(daysToFreeze(days(1), 5, [], TODAY)).toEqual([]);
  });

  it('days without study cost a little, the first one of a week is free', () => {
    const begin = startGame(library({ dailyStats: days(9) }), at(10, 0, '2026-12-22'), 'ABC234');
    const rich: Playing = { ...begin, game: { ...begin.game, rating: 1500, best: 1500, shields: 0 } };
    // Tuesday 22 to Tuesday 29: eight days in two weeks, two of them free
    const next = openDay(rich, at(10));
    expect(next.game.rating).toBe(afterMissedDays(1500, 1500, 6));
    expect(kinds(next)).toContain('loss');
    const one = openDay({ ...rich, game: { ...rich.game, day: '2026-12-29' } }, at(10));
    expect(one.game.rating).toBe(1500);
  });
});

describe('race and records', () => {
  it('races against yesterday and the best day at the same time of the clock', () => {
    const hours = Array<number>(24).fill(0);
    hours[8] = 40;
    hours[10] = 60;
    const ghostDay = {
      ...day('2026-12-29', 100),
      honest: { ...honest(studied(start(), { videoId: 'a', focus: 1, stretches: [] }, at(10))), focus: 6000, hours },
    };
    const stats = { '2026-12-20': day('2026-12-20', 200), '2026-12-29': ghostDay };
    expect(minutesUntil(ghostDay, at(10, 30))).toBeCloseTo(70, 5);
    expect(minutesUntil(stats['2026-12-20'], at(10, 30))).toBeNull();
    const ghosts = ghostsOf(stats, TODAY, at(10, 30));
    expect(ghosts.map((ghost) => [ghost.kind, ghost.total, ghost.now && Math.round(ghost.now)])).toEqual([
      ['yesterday', 100, 70],
      ['best', 200, null],
    ]);
    expect(raceText(50, ghosts[0], { title: 'Ratio', minutes: 60 })).toBe(
      '20 min behind yesterday at this time. Finish "Ratio" and you win the day.'
    );
    expect(raceText(90, ghosts[0], null)).toBe('20 min ahead of yesterday at this time. 11 more minutes win the day.');
    expect(raceText(101, ghosts[0], null)).toContain('beaten');
    expect(ghostsOf({}, TODAY, at(10))).toEqual([]);
  });

  it('says a new record once and then lets it grow', () => {
    const begin = start({
      dailyStats: { '2026-12-20': day('2026-12-20', 60) },
      playlists: [playlist('maths', [lecture('a', { duration: 5 * HOUR })])],
    });
    expect(begin.game.records.day).toMatchObject({ value: HOUR, day: '2026-12-20' });
    const { state } = watch(begin, 'a', 0, 1.5 * HOUR, at(10));
    expect(state.game.news.filter((news) => news.title.includes('longest study day'))).toHaveLength(1);
    expect(recordsOf(state).day!.value).toBeCloseTo(1.5 * HOUR, -1);
    const next = openDay(state, at(9, 0, '2026-12-31'));
    expect(next.game.records.day!.value).toBeCloseTo(1.5 * HOUR, -1);
    expect(next.game.records.stretch!.value).toBeCloseTo(1.5 * HOUR, -1);
  });
});

describe('levels and milestones', () => {
  it('every playlist has its own level without an end', () => {
    expect([0, 59, 60, 149, 150, 270].map((points) => skillAt(points).level)).toEqual([1, 1, 2, 2, 3, 4]);
    for (let level = 1; level < 300; level++) {
      expect(skillAt(pointsForLevel(level)).level).toBe(level);
      expect(skillAt(pointsForLevel(level + 1) - 1).level).toBe(level);
    }
    const { state } = watch(start(), 'a', 0, HOUR, at(10));
    expect(skillOf(state.playlists[0], state.dailyStats)).toMatchObject({ points: 80, level: 2 });
    expect(skillOf(playlist('old', [lecture('x', { watchTime: 2 * HOUR })]), {}).points).toBe(120);
  });

  it('milestones always have a next step', () => {
    const steps = Array.from({ length: 40 }, (_, n) => stepAt([1, 5], n));
    expect(steps.slice(0, 12)).toEqual([1, 5, 10, 15, 20, 30, 40, 50, 60, 80, 100, 150]);
    expect(steps.every((step, i) => i === 0 || step > steps[i - 1])).toBe(true);
    expect([0, 1, 4, 5, 30].map(tierName)).toEqual(['Not yet', 'Bronze', 'Diamond', '★1', '★26']);
    const rich = library({
      dailyStats: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [shiftDay(TODAY, -i), day(shiftDay(TODAY, -i), 400)])),
    });
    const hours = milestonesOf(rich).find(({ id }) => id === 'hours')!;
    expect(hours.tier).toBeGreaterThan(12);
    expect(hours.part).toBeLessThan(1);
  });
});

describe('the first day', () => {
  it('counts everything that was studied before, also for a library without a game', () => {
    const history = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [shiftDay(TODAY, -i), day(shiftDay(TODAY, -i), 120, 2)]));
    const state = start({
      dailyStats: history,
      playlists: [playlist('maths', [lecture('a', { completed: true }), lecture('b', { lastPosition: 900, watchTime: 800 }), lecture('c')])],
    });
    expect(state.game.rating).toBeGreaterThan(1600);
    expect(state.game.history).toHaveLength(40);
    expect(xpOf(state)).toBeGreaterThan(40 * 1200);
    expect(kinds(state)).toEqual(['welcome']);
    expect(video(state, 'a').earned).toBe(true);
    expect(video(state, 'b').seen).toEqual([[0, 900]]);
    expect(video(state, 'c').seen).toBeUndefined();
    // Nothing is paid twice
    expect(openDay(state, at(11))).toBe(state);
    // Somebody new sees no message
    expect(start().game.news).toEqual([]);
    // Ticking off a hundred lectures without watching gives nothing
    expect(start({ dailyStats: { [TODAY]: { ...day(TODAY, 0), videosCompleted: 100 } } }).game.rating).toBe(START_RATING);
  });

  it('brings a game from before the Indian ranks to the new ladder, and nobody loses points', () => {
    const past = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [shiftDay(TODAY, -i), day(shiftDay(TODAY, -i), 120, 2)]));
    const fresh = start({ dailyStats: past });
    const { ladder, ...game } = fresh.game;
    expect(ladder).toBe(3);
    // The first ladder gave fewer points for the same study
    const before = { ...fresh, game: { ...game, rating: 1480, best: 1480, history: [[TODAY, 1480]], news: [] } } as Playing;
    const after = openDay(before, at(11));
    expect(after.game).toMatchObject({ rating: fresh.game.rating, best: fresh.game.rating, history: fresh.game.history, ladder: 3 });
    expect(after.game.news).toMatchObject([{ kind: 'rank', title: rankAt(after.game.rating).title }]);
    expect(openDay(after, at(11))).toBe(after);
    // A higher rating stays as it is
    const strong = openDay({ ...before, game: { ...before.game, rating: 5000, best: 5200 } }, at(11));
    expect(strong.game).toMatchObject({ rating: 5000, best: 5200, history: [[TODAY, 5000 - 3520]] });
  });

  it('moves a game that began at 700 to the start at 0, once', () => {
    const fresh = start();
    const old = (rating: number, best = rating): Playing => ({
      ...fresh,
      game: {
        ...fresh.game,
        ladder: 2,
        rating,
        best,
        history: [
          [shiftDay(TODAY, -1), 700],
          [TODAY, rating],
        ],
        news: [],
      },
    });
    const moved = openDay(old(700), at(11));
    expect(moved.game).toMatchObject({ ladder: 3, rating: 0, best: 0, news: [{ kind: 'welcome', title: 'You are Jigyasu' }] });
    expect(openDay(moved, at(11))).toBe(moved);
    expect(openDay(old(640, 700), at(11)).game).toMatchObject({ rating: 0, best: 0 });
    const few = openDay(old(790, 820), at(11)).game;
    expect(few.rating).toBeGreaterThan(300);
    expect(few.best).toBeGreaterThan(few.rating);
    expect(few.history).toEqual([
      [shiftDay(TODAY, -1), 0],
      [TODAY, few.rating],
    ]);
    // Whoever is further keeps his number, without a message
    expect(openDay(old(1500), at(11)).game).toMatchObject({ ladder: 3, rating: 1500, best: 1500, news: [] });
    // More points before are never fewer points after
    const after = Array.from({ length: 400 }, (_, i) => openDay(old(650 + i), at(11)).game.rating);
    expect(after).toEqual([...after].sort((a, b) => a - b));
  });

  it('tells about every step and every new rank once', () => {
    const first = watch(start(), 'a', 0, HOUR, at(9));
    expect(first.state.game.news.filter(({ kind }) => kind === 'step')).toMatchObject([{ title: 'Jigyasu II' }]);
    const near = { ...first.state, game: { ...first.state.game, rating: 780, best: 780, news: [] } };
    const second = watch(near, 'b', 0, HOUR, first.end);
    expect(second.state.game.rating).toBeGreaterThanOrEqual(800);
    expect(second.state.game.news.filter(({ kind }) => kind === 'rank')).toMatchObject([{ title: 'Pathik', text: 'The Pathfinder' }]);
    // The same rank again, after some points were lost, is not news
    const lower = { ...second.state, game: { ...second.state.game, rating: 790, news: [] } };
    const { news } = watch(lower, 'c', 0, HOUR, second.end).state.game;
    expect(news.filter(({ kind, title }) => kind === 'rank' && title === 'Pathik')).toEqual([]);
  });

  it('is quiet about steps when GOD is reached, because nothing is above him', () => {
    const begin = start();
    const near: Playing = { ...begin, game: { ...begin.game, rating: 9998, best: 9998, news: [] } };
    const reached = watch(near, 'a', 0, HOUR, at(9));
    expect(reached.state.game.news.filter(({ kind }) => kind === 'rank' || kind === 'step')).toMatchObject([{ kind: 'rank', title: 'GOD' }]);
    const later = watch({ ...reached.state, game: { ...reached.state.game, news: [] } }, 'b', 0, HOUR, reached.end);
    expect(later.state.game.rating).toBeGreaterThan(reached.state.game.rating);
    expect(kinds(later.state)).not.toContain('step');
    expect(kinds(later.state)).not.toContain('rank');
  });

  it('messages go away when they were read, and points survive a deleted history', () => {
    const { state } = watch(start(), 'a', 0, HOUR, at(10));
    const ids = state.game.news.map((news) => news.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect((readNews(state, ids[0]) as Playing).game.news).toHaveLength(ids.length - 1);
    const read = readNews(state, ids[ids.length - 1]) as Playing;
    expect(read.game.news).toEqual([]);
    expect(readNews(read, 1e15)).toBe(read);
    const empty = withoutHistory(state) as Playing;
    expect(empty.dailyStats).toEqual({});
    expect(xpOf(empty)).toBe(xpOf(state));
    expect(empty.game.rating).toBe(state.game.rating);
  });
});

describe('the store', () => {
  const rich = (xp: number, now = at(10)): Playing => {
    const state = start({}, now);
    return { ...state, game: { ...state.game, xp } };
  };

  it('takes only XP that was earned, and nothing twice', () => {
    const poor = rich(5999);
    expect(whyNot(poor, 'palette-mango')).toBe('money');
    expect(buy(poor, 'palette-mango', at(10))).toBe(poor);
    const state = buy(rich(7000), 'palette-mango', at(10));
    expect(balanceOf(state)).toBe(1000);
    expect(state.game).toMatchObject({ owned: ['palette-mango'], wears: { palette: 'palette-mango' } });
    expect(whyNot(state, 'palette-mango')).toBe('owned');
    // Spending changes nothing about what was earned
    expect(xpOf(state)).toBe(7000);
    expect((wear(state, 'palette', null) as Playing).game.wears).toEqual({});
    expect(wear(state, 'palette', 'palette-mint')).toBe(state);
    expect(wear(state, 'title', 'palette-mango')).toBe(state);
    expect(whyNot(state, 'nothing')).toBe('unknown');
  });

  it('has room for five shields, and palettes that are sold only in their month', () => {
    let state = rich(100_000);
    while (!whyNot(state, 'shield')) state = buy(state, 'shield', at(10));
    expect(state.game.shields).toBe(5);
    expect(whyNot(state, 'shield')).toBe('full');
    expect(whyNot(state, 'palette-snow')).toBeNull();
    expect(whyNot(state, 'palette-kites')).toBe('season');
    for (let month = 1; month <= 12; month++) {
      const key = `2027-${String(month).padStart(2, '0')}-10`;
      expect(ITEMS.filter((item) => item.month !== undefined && isOnSale(item, key))).toHaveLength(1);
    }
  });

  it('every palette can be read', () => {
    const ids = new Set(ITEMS.map((item) => item.id));
    expect(ids.size).toBe(ITEMS.length);
    for (const { name, colors } of ITEMS) {
      if (!colors) continue;
      const { blue, ...light } = colors;
      expect(contrast(blue, '#ffffff'), `${name}: white letters`).toBeGreaterThan(4.5);
      for (const [key, color] of Object.entries(light)) expect(contrast(color, '#0a0a0a'), `${name}: ${key}`).toBeGreaterThan(6);
    }
  });
});

describe('codes for friends', () => {
  const friend = { id: 'QW3RTY', name: 'Ravi Kumar', rating: 1640, minutes: 725, streak: 12, week: '2026-12-28' };

  it('bring all numbers to the other side, also out of a chat message', () => {
    const code = writeCode(friend);
    expect(code).toMatch(/^SVP-[0-9A-Z]+$/);
    expect(code.length).toBeLessThan(70);
    expect(readCode(code)).toEqual({ ok: true, friend });
    expect(readCode(`I did 12 hours this week. Beat me: *${code}*\nTry it too!`)).toEqual({ ok: true, friend });
    expect(readCode(code.toLowerCase())).toEqual({ ok: true, friend });
    const hindi = { ...friend, name: 'शालिन चौधरी' };
    const back = readCode(writeCode(hindi));
    expect(back.ok && back.friend.name.length).toBeGreaterThan(3);
    expect(readCode(writeCode({ ...friend, name: '', rating: 999_999, minutes: -5 }))).toMatchObject({
      ok: true,
      friend: { name: 'Friend', rating: 65535, minutes: 0 },
    });
  });

  it('a changed code is found', () => {
    const code = writeCode(friend);
    let found = 0;
    for (let i = 4; i < code.length; i++) {
      const other = code[i] === '7' ? '8' : '7';
      if (!readCode(code.slice(0, i) + other + code.slice(i + 1)).ok) found += 1;
    }
    expect(found).toBe(code.length - 4);
    expect(readCode('hello')).toEqual({ ok: false, problem: 'none' });
    expect(readCode(code.slice(0, 20))).toEqual({ ok: false, problem: 'broken' });
  });

  it('a newer code replaces an older one, the own code is nobody', () => {
    const state = start();
    const one = withFriend(state, friend) as Playing;
    expect(one.game.friends).toEqual([friend]);
    const newer = { ...friend, minutes: 900 };
    expect((withFriend(one, newer) as Playing).game.friends).toEqual([newer]);
    expect(withFriend(one, { ...friend, minutes: 10 })).toBe(one);
    expect(withFriend(one, { ...friend, week: '2026-12-21', minutes: 5000 })).toBe(one);
    expect(withFriend(state, { ...friend, id: 'ABC234' })).toBe(state);
    expect(myself(watch(state, 'a', 0, HOUR, at(10)).state, at(12))).toMatchObject({ id: 'ABC234', minutes: 60, week: '2026-12-28' });
  });
});

describe('saving the game', () => {
  const played = () => {
    let state = watch(start({ dailyStats: { '2026-12-20': day('2026-12-20', 90, 1) } }), 'a', 0, HOUR, at(10)).state;
    state = monkEnded(noted(state, 3, at(12)), 25, true, at(12));
    state = { ...state, game: { ...state.game, xp: 50_000, medals: { '2026-11': 2 }, frozen: ['2026-12-21'] } };
    state = buy(state, 'title-topper', at(12));
    return withFriend(state, { id: 'QW3RTY', name: 'Ravi', rating: 1640, minutes: 725, streak: 12, week: '2026-12-28' }) as Playing;
  };

  it('comes back complete from a backup', async () => {
    const state = played();
    const made = await createBackupFile(state);
    if (!made.ok) throw new Error(made.message);
    const read = await parseBackupText(made.text);
    if (!read.ok) throw new Error(read.message);
    const none = { blobIds: new Set<string>(), fileHandleIds: new Set<string>(), directoryHandleIds: new Set<string>() };
    const back = buildCandidateState(read.data, createDefaultState(), none);
    if (!back.ok) throw new Error(back.message);
    expect(back.state.game).toEqual(state.game);
    expect(back.state.dailyStats).toEqual(state.dailyStats);
    expect(video(back.state, 'a')).toMatchObject({ seen: video(state, 'a').seen, earned: true });
    expect(xpOf(back.state as Playing)).toBe(xpOf(state));
  });

  it('a backup from an older version starts with its study history', async () => {
    const made = await createBackupFile(library({ dailyStats: { '2026-12-20': day('2026-12-20', 90, 1) } }));
    if (!made.ok) throw new Error(made.message);
    const read = await parseBackupText(made.text);
    expect(read.ok && read.data.game).toBeUndefined();
    expect(read.ok && openDay({ ...library(), dailyStats: read.data.dailyStats }, at(10)).game.rating).toBeGreaterThan(START_RATING);
  });

  it('leaves out what does not fit, instead of breaking', () => {
    const { game } = played();
    expect(readGame(JSON.parse(JSON.stringify(game)))).toEqual(game);
    expect(readGame(null)).toBeUndefined();
    expect(readGame({ day: 'today', rating: 5 })).toBeUndefined();
    const broken = readGame({
      ...game,
      rating: 1500.6,
      best: -4,
      shields: 900,
      owned: ['title-topper', 'free-money', 7],
      wears: { title: 'title-legend', palette: 'title-topper' },
      history: [['2026-12-01', 5], 'x', [1, 2]],
      friends: [{ id: '<b>', week: '2026-12-28' }, null],
      news: [{ kind: 'virus', title: 'x' }, { kind: 'gain' }],
      quests: { day: 5 },
      medals: { '2026-12': 3, evil: 5 },
    })!;
    expect(broken).toMatchObject({
      rating: 1501,
      best: 1501,
      shields: 5,
      owned: ['title-topper'],
      wears: {},
      history: [['2026-12-01', 5]],
      friends: [],
      news: [],
    });
    expect(broken.quests).toEqual({ day: game.day, list: [] });
    expect(broken.medals).toEqual({ '2026-12': 3 });
    expect(readSeen([[5, 1], [1, 5], 'x', [3]])).toEqual([[1, 5]]);
    expect(daysBetween('2026-12-28', '2027-01-04')).toBe(7);
  });
});

/** How well letters can be read on a colour. 4.5 is enough for text, 21 is black on white. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, blue] = [1, 3, 5].map((i) => {
      const part = parseInt(hex.slice(i, i + 2), 16) / 255;
      return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

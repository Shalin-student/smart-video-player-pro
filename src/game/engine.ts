import { patchVideo } from '../app/lectures';
import { calculateStreaks, STREAK_MIN_SECONDS } from '../lib/storage';
import type { DailyWatchStats, PlayerAppState, Playlist, VideoItem } from '../types/player';
import { toLocalDateKey } from '../utils/format';
import { bossFor, bossName, damageTo } from './boss';
import { daysBetween, mondayOf, monthOf, shiftDay } from './calendar';
import { addStretches, coverage, HONEST_PART, qualityOf, Stretch } from './honest';
import { newId } from './me';
import { medalOf } from './medals';
import { milestonesOf, tierName } from './milestones';
import { boxOf, minutesOf, questProgress, questsFor, questText } from './quests';
import { rankAt } from './ranks';
import { afterMissedDays, bonusFor, gainFor, START_RATING } from './rating';
import { skillOf } from './skills';
import { bestStreak, daysToFreeze, MOST_SHIELDS } from './streak';
import type { GameState, HonestDay, News, PersonalRecord, RecordKind } from './types';
import {
  BLOCK_SEC,
  COMBO_ENDS_MS,
  comboNow,
  emptyDay,
  LONGEST_DAY_SEC,
  multiplierOf,
  NOTES_A_DAY,
  REVIEWS_A_DAY,
  SHORT_PAUSE_MS,
  XP_NOTE,
  XP_PER_MINUTE,
  XP_REVIEW,
  xpForLecture,
} from './xp';

/** A library with a running game. */
export type Playing = PlayerAppState & { game: GameState };

const MOST_NEWS = 24;
const MOST_HISTORY = 4000;
/** A day with less study than this counts as missed. */
const ACTIVE_MINUTES = 10;
const BOSS_XP = 1500;
const FULL_BAG_XP = 2500;
const QUEST_SHARE = 1 / 20;
const ALL_QUESTS_SHARE = 1 / 10;
const BOSS_SHARE = 1 / 4;
const MONK_SHARE = 1 / 10;

/* ---------- Small changes ---------- */

const patch = (state: Playing, change: Partial<GameState>): Playing => ({ ...state, game: { ...state.game, ...change } });

function tell(state: Playing, now: Date, news: Omit<News, 'id'>): Playing {
  const list = state.game.news;
  const id = Math.max(now.getTime(), (list[list.length - 1]?.id ?? 0) + 1);
  return patch(state, { news: [...list, { id, ...news }].slice(-MOST_NEWS) });
}

const honestOf = (state: PlayerAppState, key: string): HonestDay => state.dailyStats[key]?.honest ?? emptyDay();

function changeDay(state: Playing, change: (day: HonestDay) => Partial<HonestDay>): Playing {
  const key = state.game.day;
  const old: DailyWatchStats = state.dailyStats[key] ?? { date: key, seconds: 0, videosCompleted: 0, sessions: 1, speedSum: 0, speedSamples: 0 };
  const honest = old.honest ?? emptyDay();
  return { ...state, dailyStats: { ...state.dailyStats, [key]: { ...old, honest: { ...honest, ...change(honest) } } } };
}
const give = (state: Playing, xp: number): Playing => changeDay(state, (day) => ({ xp: day.xp + xp }));

/** Changes the rating, and tells about a new rank. */
function rate(state: Playing, by: number, now: Date): Playing {
  if (by === 0) return state;
  const { best, history, day } = state.game;
  const rating = state.game.rating + by;
  const past = history[history.length - 1]?.[0] === day ? history.slice(0, -1) : history;
  const next = patch(state, { rating, best: Math.max(best, rating), history: [...past, [day, rating] as [string, number]].slice(-MOST_HISTORY) });
  if (rating <= best) return next;
  const [rank, old] = [rankAt(rating), rankAt(best)];
  if (rank.title !== old.title) return tell(next, now, { kind: 'rank', title: rank.title, text: rank.about });
  if (rank.step === old.step || !rank.ahead) return next;
  return tell(next, now, { kind: 'step', title: rank.full, text: `${rank.ahead.step - rating} points to ${rank.ahead.stepName}` });
}

/** All XP so far, and what is left to spend. */
export const xpOf = (state: Playing) => Math.floor(state.game.xp + (state.dailyStats[state.game.day]?.honest?.xp ?? 0));
export const balanceOf = (state: Playing) => xpOf(state) - state.game.spent;

/* ---------- The first day ---------- */

interface Past {
  rating: number;
  history: [string, number][];
  /** Of all days before today, and of today. */
  xp: number;
  xpToday: number;
  bestDay?: PersonalRecord;
}

/** What the study days until today are worth, also those from versions without a game. */
function pastOf({ dailyStats }: PlayerAppState, today: string): Past {
  const past: Past = { rating: START_RATING, history: [], xp: 0, xpToday: 0 };
  const days = Object.keys(dailyStats)
    .filter((key) => key <= today)
    .sort();
  for (const key of days) {
    const { seconds, videosCompleted } = dailyStats[key];
    const minutes = Math.min(LONGEST_DAY_SEC, seconds) / 60;
    // Lectures that were only ticked off give nothing
    const lectures = Math.min(videosCompleted, Math.floor(minutes / 4));
    let gain = lectures === 0 && minutes >= 20 ? gainFor(past.rating, minutes, 0.5) : 0;
    for (let i = 0; i < lectures; i++) gain += gainFor(past.rating + gain, minutes / lectures);
    past.rating += gain;
    if (gain > 0) past.history.push([key, past.rating]);
    const points = minutes * XP_PER_MINUTE + lectures * xpForLecture(lectures > 0 ? minutes / lectures : 0);
    if (key === today) past.xpToday = points;
    else past.xp += points;
    if (key < today && seconds >= 1800 && seconds > (past.bestDay?.value ?? 0)) past.bestDay = { value: Math.round(seconds), day: key };
  }
  return past;
}

/** The ladder of the Indian ranks, from 0 on. The first one had other steps and gave fewer points, the second one began at 700. */
const LADDER = 3;
/** From here on, the same lectures lead to about the same rating on the second ladder and on this one. */
const SAME_FROM = 940;
const fromZero = (rating: number) => (rating >= SAME_FROM ? rating : Math.max(0, Math.round(((rating - 700) * SAME_FROM) / (SAME_FROM - 700))));

/** Brings a game from an older ladder to the new one. From the first one, what was studied so far is counted again, and nobody loses points. */
function onNewLadder(state: Playing, now: Date): Playing {
  const { game } = state;
  if (game.ladder === LADDER) return state;
  if (game.ladder === 2) {
    const history = game.history.map(([day, then]): [string, number] => [day, fromZero(then)]);
    const moved = patch(state, { ladder: LADDER, rating: fromZero(game.rating), best: fromZero(game.best), history });
    if (moved.game.rating === game.rating) return moved;
    return tell(moved, now, {
      kind: 'welcome',
      title: `You are ${rankAt(moved.game.rating).title}`,
      text: `Everybody starts at 0 now. Counted from there, your study so far is worth ${moved.game.rating} points.`,
    });
  }
  const { rating, history } = pastOf(state, state.game.day);
  const isMore = rating > state.game.rating;
  const best = Math.max(state.game.best, rating);
  const next = patch(state, { ladder: LADDER, ...(isMore ? { rating, history: history.slice(-MOST_HISTORY), best } : {}) });
  const rank = rankAt(next.game.rating);
  return tell(next, now, { kind: 'rank', title: rank.title, text: `The ranks are new. All your study so far counts, so you are ${rank.title} now.` });
}

/** Starts the game. Everything that was studied before counts, so nobody begins at zero. */
export function startGame(state: PlayerAppState, now: Date, me = newId()): Playing {
  const today = toLocalDateKey(now);
  const { rating, history, xp, xpToday, bestDay } = pastOf(state, today);
  const streak = bestStreak(state.dailyStats);

  const library = {
    ...state,
    playlists: state.playlists.map((playlist) => ({
      ...playlist,
      videos: playlist.videos.map((video): VideoItem => {
        if (video.completed) return { ...video, earned: true };
        // The older versions did not write down which part was watched. Believe it, when enough time was spent
        const trusted = video.lastPosition > 5 && video.watchTime >= video.lastPosition / 4;
        return trusted ? { ...video, seen: [[0, Math.round(video.lastPosition)]] } : video;
      }),
    })),
  };
  const monday = mondayOf(today);
  const game: GameState = {
    day: today,
    xp: Math.round(xp),
    spent: 0,
    rating,
    best: rating,
    ladder: LADDER,
    history,
    shields: 1,
    frozen: [],
    quests: { day: today, list: [] },
    boss: { week: monday, hp: 0 },
    medals: {},
    questsDone: 0,
    iron: 0,
    ironBest: 0,
    records: { ...(bestDay ? { day: bestDay } : {}), ...(streak && streak.days >= 2 ? { streak: { value: streak.days, day: streak.until } } : {}) },
    milestones: {},
    levels: {},
    owned: [],
    wears: {},
    me,
    friends: [],
    news: [],
  };
  let next: Playing = { ...library, game };
  const already = state.dailyStats[today];
  if (already) {
    next = changeDay(next, () => ({ focus: already.seconds, xp: xpToday, lectures: 0 }));
    const own = Object.entries(already.byPlaylist ?? {}).map(([id, day]) => [id, { ...day, focus: day.seconds }]);
    next = { ...next, dailyStats: { ...next.dailyStats, [today]: { ...next.dailyStats[today], byPlaylist: Object.fromEntries(own) } } };
  }
  next = patch(next, { quests: questsFor(next, today, now.getHours(), me), boss: bossFor(next.dailyStats, today) });
  // What was reached long ago is there already, without a flood of messages
  next = patch(next, {
    milestones: Object.fromEntries(milestonesOf(next).map((milestone) => [milestone.id, milestone.tier])),
    levels: levelsOf(next),
  });
  if (Object.keys(state.dailyStats).length === 0) return next;
  return tell(next, now, {
    kind: 'welcome',
    title: `You start as ${rankAt(rating).title}`,
    text: `Your study so far counts: rating ${rating} and ${Math.round(xp + xpToday).toLocaleString('en-IN')} XP.`,
  });
}

/* ---------- A new day ---------- */

/** Closes the days until today: shields, missed days, new quests, and on Mondays a new boss. */
export function openDay(state: PlayerAppState, now: Date): Playing {
  const today = toLocalDateKey(now);
  if (!state.game) return startGame(state, now);
  const known = onNewLadder(state as Playing, now);
  const { game } = known;
  // A clock that was set back changes nothing
  if (today <= game.day) return known;

  let next = patch(closeRecords(known), { day: today, xp: Math.round(game.xp + (state.dailyStats[game.day]?.honest?.xp ?? 0)) });
  const saved = daysToFreeze(state.dailyStats, game.shields, game.frozen, today);
  const { current: streak } = calculateStreaks(state.dailyStats, STREAK_MIN_SECONDS, now, [...game.frozen, ...saved]);
  if (saved.length > 0 && streak >= 2) {
    next = patch(next, { shields: game.shields - saved.length, frozen: [...game.frozen, ...saved] });
    next = tell(next, now, {
      kind: 'shield',
      title: `A shield saved your streak of ${streak} days`,
      text: `${next.game.shields} left. A beaten boss gives you a new one.`,
    });
  }

  // The first missed day of every week is free
  const freeWeeks = new Set<string>();
  let missed = 0;
  for (let i = 0; i < Math.min(60, daysBetween(game.day, today)); i++) {
    const key = shiftDay(today, -1 - i);
    if (minutesOf(state.dailyStats[key]) >= ACTIVE_MINUTES || next.game.frozen.includes(key)) continue;
    if (freeWeeks.has(mondayOf(key))) missed += 1;
    else freeWeeks.add(mondayOf(key));
  }
  const rating = afterMissedDays(game.rating, game.best, missed);
  if (rating < game.rating) {
    next = rate(next, rating - game.rating, now);
    next = tell(next, now, {
      kind: 'loss',
      title: 'Welcome back!',
      text: `The days without study cost ${game.rating - rating} points. One lecture brings them back.`,
      rating: rating - game.rating,
    });
  }

  next = patch(next, { quests: questsFor(next, today, now.getHours(), game.me) });
  if (mondayOf(today) !== game.boss.week) next = patch(next, { boss: bossFor(next.dailyStats, today) });
  return checkMilestones(next, now);
}

/* ---------- Records ---------- */

const streakNow = (state: Playing, now: Date) => calculateStreaks(state.dailyStats, STREAK_MIN_SECONDS, now, state.game.frozen);

/** Today's values also count before the day is closed. */
export function recordsOf(state: Playing): GameState['records'] {
  const { day, records } = state.game;
  const honest = honestOf(state, day);
  const better = (kind: RecordKind, value: number): Partial<GameState['records']> =>
    value > (records[kind]?.value ?? 0) ? { [kind]: { value: Math.round(value), day } } : {};
  return { ...records, ...better('day', honest.focus), ...better('stretch', honest.longest) };
}
const closeRecords = (state: Playing) => patch(state, { records: recordsOf(state) });

const LEAST: Record<'day' | 'stretch', number> = { day: 1800, stretch: 1500 };

function checkRecords(state: Playing, now: Date): Playing {
  const { day, records } = state.game;
  const honest = honestOf(state, day);
  let next = state;
  const values = { day: honest.focus, stretch: honest.longest };
  for (const kind of ['day', 'stretch'] as const) {
    const old = records[kind];
    // Said once, when it is passed. After that the record grows quietly
    if (values[kind] <= (old?.value ?? LEAST[kind]) || old?.day === day) continue;
    next = patch(next, { records: { ...next.game.records, [kind]: { value: Math.round(values[kind]), day } } });
    if (old)
      next = tell(next, now, {
        kind: 'record',
        title: kind === 'day' ? 'Your longest study day ever' : 'Your longest focus without a break',
        text: `The old record was ${Math.floor(old.value / 3600)} h ${Math.floor((old.value % 3600) / 60)} min.`,
      });
  }
  const { current } = streakNow(next, now);
  const longest = next.game.records.streak;
  if (current >= 2 && current > (longest?.value ?? 0)) {
    next = patch(next, { records: { ...next.game.records, streak: { value: current, day } } });
    if (longest && longest.value >= 3 && shiftDay(day, -1) !== longest.day)
      next = tell(next, now, { kind: 'record', title: `Your longest streak: ${current} days` });
  }
  return next;
}

/* ---------- Lectures ---------- */

const ownerOf = (state: PlayerAppState, videoId: string) => state.playlists.find((playlist) => playlist.videos.some((v) => v.id === videoId));

/** Is every lecture of this playlist really watched? Then the days that it took can be a record. */
function finishPlaylist(state: Playing, playlist: Playlist, now: Date): Playing {
  if (playlist.videos.length < 3 || playlist.videos.some((video) => !video.earned)) return state;
  const { day, records } = state.game;
  const first = Object.keys(state.dailyStats)
    .filter((key) => (state.dailyStats[key].byPlaylist?.[playlist.id]?.seconds ?? 0) > 0)
    .sort()[0];
  const days = daysBetween(first ?? day, day) + 1;
  const old = records.playlist;
  const isFastest = !old || days < old.value;
  const next = isFastest ? patch(state, { records: { ...records, playlist: { value: days, day, name: playlist.name } } }) : state;
  return tell(next, now, {
    kind: 'record',
    title: `Playlist finished: ${playlist.name}`,
    text: `${playlist.videos.length} lectures in ${days} ${days === 1 ? 'day' : 'days'}${isFastest && old ? ', your fastest one so far' : ''}.`,
  });
}

/** Pays a finished lecture, when it was really watched and has not been paid yet. */
export function checkLecture(state: Playing, videoId: string, now: Date): Playing {
  const video = ownerOf(state, videoId)?.videos.find((v) => v.id === videoId);
  if (!video || !video.completed || video.earned) return state;
  const part = coverage(video.seen, video.duration);
  if (part < HONEST_PART) return state;
  const minutes = video.duration / 60;
  const quality = qualityOf(part, video.watchTime, video.duration);
  const rating = gainFor(state.game.rating, minutes, quality);
  const at = now.getTime();
  const combo = comboNow(honestOf(state, state.game.day), at) + 1;
  const xp = Math.round(xpForLecture(minutes) * quality * multiplierOf(combo));
  let next = { ...patchVideo(state, videoId, { earned: true }), game: state.game };
  next = changeDay(next, (day) => ({ combo, top: Math.max(day.top, combo), at, lectures: day.lectures + 1, xp: day.xp + xp }));
  next = tell(next, now, { kind: 'gain', title: video.title, xp, rating });
  next = rate(next, rating, now);
  const playlist = ownerOf(next, videoId);
  return playlist ? finishPlaylist(checkLevel(next, playlist, now), playlist, now) : next;
}

const levelsOf = (state: Playing) =>
  Object.fromEntries(
    state.playlists.map((playlist) => [playlist.id, skillOf(playlist, state.dailyStats).level]).filter(([, level]) => Number(level) > 1)
  );

/** A playlist has reached a new level. That is said after a finished lecture. */
function checkLevel(state: Playing, playlist: Playlist, now: Date): Playing {
  const { level } = skillOf(playlist, state.dailyStats);
  if (level <= (state.game.levels[playlist.id] ?? 1)) return state;
  const next = patch(state, { levels: { ...state.game.levels, [playlist.id]: level } });
  return tell(next, now, { kind: 'level', title: `Level ${level}: ${playlist.name}` });
}

/* ---------- Quests, boss, milestones ---------- */

function checkQuests(state: Playing, now: Date): Playing {
  const { quests, day, questsDone } = state.game;
  const fresh = quests.list.filter((quest) => !quest.done && questProgress(quest, state, day) >= quest.goal);
  if (fresh.length === 0) return state;
  const list = quests.list.map((quest) => (fresh.includes(quest) ? { ...quest, done: true } : quest));
  const all = list.every((quest) => quest.done);
  let next = patch(state, { quests: { ...quests, list, ...(all ? { box: 'ready' as const } : {}) }, questsDone: questsDone + fresh.length });
  for (const quest of fresh) {
    const rating = bonusFor(next.game.rating, QUEST_SHARE);
    next = tell(give(next, quest.xp), now, { kind: 'quest', title: 'Quest done', text: questText(quest), xp: quest.xp, rating });
    next = rate(next, rating, now);
  }
  if (!all) return next;
  const rating = bonusFor(next.game.rating, ALL_QUESTS_SHARE);
  return rate(tell(next, now, { kind: 'quest', title: 'All quests of today done', text: 'A surprise box waits for you.', rating }), rating, now);
}

function checkBoss(state: Playing, now: Date): Playing {
  const { boss, day, shields, medals } = state.game;
  if (boss.beaten || damageTo(boss, state.dailyStats) < boss.hp) return state;
  const month = monthOf(day);
  const beaten = (medals[month] ?? 0) + 1;
  const isFull = shields >= MOST_SHIELDS;
  const xp = BOSS_XP + (isFull ? FULL_BAG_XP : 0);
  const rating = bonusFor(state.game.rating, BOSS_SHARE);
  let next = patch(state, {
    boss: { ...boss, beaten: day },
    shields: isFull ? shields : shields + 1,
    medals: { ...medals, [month]: beaten },
  });
  next = tell(give(next, xp), now, {
    kind: 'boss',
    title: `You beat ${bossName(boss.week)}`,
    text: isFull ? 'Your bag of shields is full, so you get more XP.' : 'You get a shield. It saves your streak on a day off.',
    xp,
    rating,
  });
  next = rate(next, rating, now);
  const medal = medalOf(month, beaten);
  if (medal.tier === medalOf(month, beaten - 1).tier) return next;
  return tell(next, now, { kind: 'medal', title: `${medal.name}: ${medal.metal}`, text: 'It stays on your shelf for ever.' });
}

/** Milestones without an end: every new step gives points once. */
export function checkMilestones(state: Playing, now: Date): Playing {
  let next = state;
  for (const { id, title, tier } of milestonesOf(state)) {
    const paid = state.game.milestones[id] ?? 0;
    if (tier <= paid) continue;
    const xp = 100 * tier;
    next = patch(give(next, xp), { milestones: { ...next.game.milestones, [id]: tier } });
    next = tell(next, now, { kind: 'milestone', title: `${title}: ${tierName(tier)}`, xp });
  }
  return next;
}

const checkAll = (state: Playing, now: Date) => checkBoss(checkQuests(checkRecords(state, now), now), now);

/* ---------- What the student does ---------- */

export interface Studied {
  videoId: string;
  /** Seconds of honest study since the last report. */
  focus: number;
  stretches: readonly Stretch[];
}

/** Some more seconds of a lecture. */
export function studied(state: PlayerAppState, { videoId, focus, stretches }: Studied, now: Date): Playing {
  let next = openDay(state, now);
  if (stretches.length > 0)
    next = { ...patchVideo(next, videoId, (video) => ({ ...video, seen: addStretches(video.seen ?? [], stretches) })), game: next.game };
  if (focus > 0) {
    const at = now.getTime();
    const hour = now.getHours();
    next = changeDay(next, (day) => {
      const pause = at - day.at - focus * 1000;
      const run = (day.at > 0 && pause <= SHORT_PAUSE_MS ? day.run : 0) + focus;
      const blocks = Math.floor(run / BLOCK_SEC) - Math.floor((run - focus) / BLOCK_SEC);
      const combo = (at - day.at <= COMBO_ENDS_MS ? day.combo : 0) + blocks;
      const paid = Math.max(0, Math.min(focus, LONGEST_DAY_SEC - day.focus));
      return {
        focus: day.focus + focus,
        hours: day.hours.map((minutes, i) => (i === hour ? Math.round((minutes + focus / 60) * 100) / 100 : minutes)),
        xp: day.xp + (paid / 60) * XP_PER_MINUTE * multiplierOf(combo),
        longest: Math.max(day.longest, run),
        run,
        at,
        combo,
        top: Math.max(day.top, combo),
      };
    });
    const playlist = ownerOf(next, videoId);
    const today = next.dailyStats[next.game.day];
    const own = playlist && today.byPlaylist?.[playlist.id];
    if (own) {
      const byPlaylist = { ...today.byPlaylist, [playlist.id]: { ...own, focus: (own.focus ?? 0) + focus } };
      next = { ...next, dailyStats: { ...next.dailyStats, [next.game.day]: { ...today, byPlaylist } } };
    }
  }
  const paid = checkLecture(next, videoId, now);
  return checkAll(paid === next ? paid : checkMilestones(paid, now), now);
}

/** A lecture was marked as finished by hand. It gives points only when it was watched. */
export const marked = (state: PlayerAppState, videoId: string, now: Date): Playing => {
  const next = checkLecture(openDay(state, now), videoId, now);
  return checkMilestones(checkAll(next, now), now);
};

/** A note, a flashcard, a picture for the notebook. */
export function noted(state: PlayerAppState, count: number, now: Date): Playing {
  const next = changeDay(openDay(state, now), (day) => {
    const paid = Math.max(0, Math.min(count, NOTES_A_DAY - day.notes));
    return { notes: day.notes + count, xp: day.xp + paid * XP_NOTE };
  });
  return checkQuests(next, now);
}

/** A flashcard was answered. */
export function reviewed(state: PlayerAppState, now: Date): Playing {
  const next = changeDay(openDay(state, now), (day) => ({
    reviews: day.reviews + 1,
    xp: day.xp + (day.reviews < REVIEWS_A_DAY ? XP_REVIEW : 0),
  }));
  return checkQuests(next, now);
}

/** A Monk Mode session is over. Only a pure one doubles its points and makes the iron streak longer. */
export function monkEnded(state: PlayerAppState, minutes: number, isPure: boolean, now: Date): Playing {
  const next = openDay(state, now);
  if (!isPure) return next.game.iron === 0 ? next : patch(next, { iron: 0 });
  const iron = next.game.iron + 1;
  const xp = Math.round(minutes * XP_PER_MINUTE * multiplierOf(comboNow(honestOf(next, next.game.day), now.getTime())));
  const rating = bonusFor(next.game.rating, MONK_SHARE * Math.min(3, minutes / 25));
  let after = changeDay(next, (day) => ({ monk: day.monk + minutes, xp: day.xp + xp }));
  after = patch(after, { iron, ironBest: Math.max(iron, next.game.ironBest) });
  after = tell(after, now, {
    kind: 'monk',
    title: `Pure focus: ${minutes} minutes`,
    text: iron > 1 ? `Iron Focus: ${iron} sessions in a row. Your points count double.` : 'Your points count double.',
    xp,
    rating,
  });
  return checkQuests(rate(after, rating, now), now);
}

/** Opens the box that comes after all three quests. */
export function openBox(state: PlayerAppState, now: Date): Playing {
  const next = openDay(state, now);
  const { quests, day, me } = next.game;
  if (quests.box !== 'ready') return next;
  return patch(give(next, boxOf(day, me)), { quests: { ...quests, box: 'open' } });
}

export const readNews = (state: PlayerAppState, until: number): PlayerAppState =>
  state.game && state.game.news.some((news) => news.id <= until)
    ? { ...state, game: { ...state.game, news: state.game.news.filter((news) => news.id > until) } }
    : state;

/** The watch history is deleted. Rating and points stay. */
export const withoutHistory = (state: PlayerAppState): PlayerAppState => ({
  ...state,
  dailyStats: {},
  ...(state.game
    ? {
        game: {
          ...state.game,
          xp: Math.round(state.game.xp + (state.dailyStats[state.game.day]?.honest?.xp ?? 0)),
          records: recordsOf(state as Playing),
        },
      }
    : {}),
});

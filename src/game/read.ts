import { ITEMS } from './items';
import { isId, newId } from './me';
import { START_RATING } from './rating';
import type { BossWeek, Friend, GameState, HonestDay, ItemKind, News, PersonalRecord, Quest, QuestDay, RecordKind } from './types';
import { emptyDay } from './xp';

/** Reads game data that comes from outside: the browser's storage or a backup file. Whatever does not fit is left out. */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const QUESTS = new Set<string>(['lecture', 'lectures', 'minutes', 'notes', 'reviews', 'early', 'ghost', 'combo', 'monk']);
const NEWS = new Set<string>(['welcome', 'gain', 'rank', 'step', 'quest', 'boss', 'record', 'medal', 'monk', 'shield', 'milestone', 'level', 'loss']);
const RECORDS: RecordKind[] = ['stretch', 'day', 'streak', 'playlist'];
const KINDS: ItemKind[] = ['palette', 'party', 'frame', 'title'];

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const number = (value: unknown, least = 0, most = 1e12, otherwise = least): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(least, Math.min(most, value)) : otherwise;
const whole = (value: unknown, least = 0, most = 1e9, otherwise = least) => Math.round(number(value, least, most, otherwise));
const text = (value: unknown, most = 200) => (typeof value === 'string' ? value.slice(0, most) : '');
const isDay = (value: unknown): value is string => typeof value === 'string' && DAY.test(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export function readHonestDay(raw: unknown): HonestDay | undefined {
  if (!isObject(raw)) return undefined;
  const hours = list(raw.hours);
  return {
    focus: number(raw.focus, 0, 86_400),
    hours: emptyDay().hours.map((_, i) => number(hours[i], 0, 60)),
    xp: number(raw.xp, 0, 1e7),
    longest: number(raw.longest, 0, 86_400),
    run: number(raw.run, 0, 86_400),
    at: number(raw.at, 0, 1e14),
    combo: whole(raw.combo, 0, 1000),
    top: whole(raw.top, 0, 1000),
    lectures: whole(raw.lectures, 0, 1000),
    notes: whole(raw.notes, 0, 1e5),
    reviews: whole(raw.reviews, 0, 1e5),
    monk: number(raw.monk, 0, 1440),
  };
}

/** The parts of a lecture that were watched. */
export function readSeen(raw: unknown): [number, number][] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const parts = raw.flatMap((part): [number, number][] => {
    if (!Array.isArray(part)) return [];
    const [from, to] = [number(part[0], 0, 1e6), number(part[1], 0, 1e6)];
    return to > from ? [[from, to]] : [];
  });
  return parts.slice(0, 100).sort((a, b) => a[0] - b[0]);
}

function readQuests(raw: unknown, day: string): QuestDay {
  if (!isObject(raw) || !isDay(raw.day)) return { day, list: [] };
  const quests = list(raw.list).flatMap((quest): Quest[] => {
    if (!isObject(quest) || typeof quest.kind !== 'string' || !QUESTS.has(quest.kind)) return [];
    return [
      {
        kind: quest.kind as Quest['kind'],
        goal: whole(quest.goal, 1, 1e5),
        xp: whole(quest.xp, 0, 5000),
        ...(typeof quest.videoId === 'string' ? { videoId: quest.videoId } : {}),
        ...(typeof quest.title === 'string' ? { title: text(quest.title, 300) } : {}),
        ...(quest.done === true ? { done: true } : {}),
      },
    ];
  });
  return { day: raw.day, list: quests.slice(0, 3), ...(raw.box === 'ready' || raw.box === 'open' ? { box: raw.box } : {}) };
}

function readBoss(raw: unknown): BossWeek | null {
  if (!isObject(raw) || !isDay(raw.week)) return null;
  return { week: raw.week, hp: whole(raw.hp, 1, 1e5), ...(isDay(raw.beaten) ? { beaten: raw.beaten } : {}) };
}

function readFriend(raw: unknown): Friend[] {
  if (!isObject(raw) || !isDay(raw.week)) return [];
  const id = text(raw.id, 8);
  if (!isId(id)) return [];
  return [
    {
      id,
      name: text(raw.name, 40) || 'Friend',
      rating: whole(raw.rating, 0, 65535),
      minutes: whole(raw.minutes, 0, 10_080),
      streak: whole(raw.streak, 0, 65535),
      week: raw.week,
    },
  ];
}

function readNews(raw: unknown): News[] {
  if (!isObject(raw) || typeof raw.kind !== 'string' || !NEWS.has(raw.kind) || typeof raw.title !== 'string') return [];
  return [
    {
      id: number(raw.id, 0, 1e14),
      kind: raw.kind as News['kind'],
      title: text(raw.title, 300),
      ...(typeof raw.text === 'string' ? { text: text(raw.text, 400) } : {}),
      ...(typeof raw.xp === 'number' ? { xp: whole(raw.xp, 0, 1e6) } : {}),
      ...(typeof raw.rating === 'number' ? { rating: whole(raw.rating, -1000, 1000, 0) } : {}),
    },
  ];
}

/** Undefined when there is no usable game: then a new one starts from the study history. */
export function readGame(raw: unknown): GameState | undefined {
  if (!isObject(raw) || !isDay(raw.day) || typeof raw.rating !== 'number' || !Number.isFinite(raw.rating)) return undefined;
  const boss = readBoss(raw.boss);
  if (!boss) return undefined;
  const rating = whole(raw.rating, 0, 1e6, START_RATING);
  const records: GameState['records'] = {};
  for (const kind of RECORDS) {
    const record = isObject(raw.records) ? raw.records[kind] : undefined;
    if (!isObject(record) || !isDay(record.day) || typeof record.value !== 'number') continue;
    const clean: PersonalRecord = { value: whole(record.value), day: record.day };
    records[kind] = typeof record.name === 'string' ? { ...clean, name: text(record.name, 300) } : clean;
  }
  const known = new Map(ITEMS.map((item) => [item.id, item.kind]));
  const owned = [...new Set(list(raw.owned))].filter((id): id is string => typeof id === 'string' && known.has(id));
  const wears: GameState['wears'] = {};
  for (const kind of KINDS) {
    const id = isObject(raw.wears) ? raw.wears[kind] : undefined;
    if (typeof id === 'string' && owned.includes(id) && known.get(id) === kind) wears[kind] = id;
  }
  const counts = (value: unknown, isKey: (key: string) => boolean) =>
    Object.fromEntries(
      Object.entries(isObject(value) ? value : {})
        .filter(([key, n]) => isKey(key) && typeof n === 'number')
        .map(([key, n]) => [key, whole(n, 0, 1000)])
    );
  return {
    day: raw.day,
    xp: number(raw.xp),
    spent: number(raw.spent),
    rating,
    best: Math.max(rating, whole(raw.best, 0, 1e6)),
    ...(typeof raw.ladder === 'number' ? { ladder: whole(raw.ladder, 1, 100) } : {}),
    history: list(raw.history).flatMap((entry): [string, number][] =>
      Array.isArray(entry) && isDay(entry[0]) && typeof entry[1] === 'number' ? [[entry[0], whole(entry[1], 0, 1e6)]] : []
    ),
    shields: whole(raw.shields, 0, 5),
    frozen: list(raw.frozen).filter(isDay),
    quests: readQuests(raw.quests, raw.day),
    boss,
    medals: counts(raw.medals, (key) => MONTH.test(key)),
    questsDone: whole(raw.questsDone),
    iron: whole(raw.iron),
    ironBest: whole(raw.ironBest),
    records,
    milestones: counts(raw.milestones, (key) => /^[a-z]{2,20}$/.test(key)),
    levels: counts(raw.levels, (key) => key.length > 0 && key.length <= 200),
    owned,
    wears,
    me: isId(text(raw.me)) ? text(raw.me) : newId(),
    friends: list(raw.friends).flatMap(readFriend).slice(0, 50),
    news: list(raw.news).flatMap(readNews).slice(-24),
  };
}

import { InkPoint, isShapeTool, MS_PAINT_BRUSHES, PaintAction, ShapeAction, TextAction } from '../lib/pauseCanvas';

/*
 * The language of a room. Everything that comes from another device goes through `readMessage`,
 * so a broken or a bad message can never do more than be ignored.
 */

/** Apps that speak another version of it cannot watch together. */
export const LANGUAGE = 1;
export const MOST_MEMBERS = 8;

export interface Lecture {
  kind: 'file' | 'youtube' | 'link';
  title: string;
  /** The ID on YouTube, or the address. A file has none: it is found by its name, its length and its size. */
  key: string;
  duration: number;
  /** In bytes. The same size means the same file, also when a friend has given it another name. */
  size?: number;
}

export interface PlayState {
  /** Goes up with every change. */
  nr: number;
  playing: boolean;
  /** The second of the video at the moment `at`, on the clock of the host. */
  position: number;
  at: number;
  rate: number;
  /** Who did it, and the number of his wish. Empty: the host himself. */
  by: string;
  wish?: string;
  /** Nobody has pressed Pause: the video of the host is still loading, and all wait for it. */
  isLoading?: boolean;
}

/** `apart`: paused only for himself. `searching`: has another lecture open. `waiting`: the lecture is not loaded yet. */
export type MemberState = 'watching' | 'apart' | 'searching' | 'waiting';
/** What every guest tells the host about his player, now and then. */
export interface Status {
  state: MemberState;
  /** How far away from the host, in milliseconds. Positive: ahead. */
  drift: number;
  isMuted: boolean;
  /** His file has another length. */
  isOther: boolean;
}
export interface Member extends Status {
  id: string;
  name: string;
  /** Its place in `COLORS`. */
  color: number;
  isHost: boolean;
  /** Through the helper when the two devices cannot reach each other directly. */
  isDirect: boolean;
}
export type Mode = 'host' | 'all';
export type Wish = 'play' | 'pause' | 'seek' | 'speed' | 'hold';

/** A line that is being drawn, or a thing that is being moved. */
export interface Live {
  /** New things, or things at a new place. Points of a line come in parts: `from` says where they belong. */
  actions: PaintAction[];
  from?: number;
}

export type Message =
  | { t: 'hello'; name: string; language: number }
  | { t: 'room'; you: string; members: Member[]; mode: Mode; lecture: Lecture | null; state: PlayState | null }
  | { t: 'members'; members: Member[] }
  | { t: 'mode'; mode: Mode }
  | { t: 'lecture'; lecture: Lecture | null }
  | { t: 'state'; state: PlayState }
  | { t: 'wish'; id: string; what: Wish; value: number; position: number }
  | { t: 'ping'; a: number }
  | { t: 'pong'; a: number; b: number }
  | ({ t: 'status' } & Status)
  | { t: 'ink'; from: string; add: PaintAction[]; remove: string[]; isAll?: boolean }
  | { t: 'live'; from: string; live: Live | null }
  | { t: 'cursor'; from: string; x: number; y: number }
  | { t: 'chat'; from: string; id: string; text: string }
  | { t: 'react'; from: string; sign: string }
  | { t: 'bye' }
  /** The page of the host closes, or is loaded again. Perhaps he comes back. */
  | { t: 'away' }
  | { t: 'no'; why: 'full' | 'version' | 'removed' };

export const REACTIONS = ['👍', '❤️', '😂', '😮', '👏', '🤔'];
export const MOST_LETTERS = 400;
const MOST_POINTS = 6000;
const MOST_ACTIONS = 1500;
const MOST_IMAGE = 1_600_000;

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, most: number): string => (typeof value === 'string' ? value.slice(0, most) : '');
const number = (value: unknown, low: number, high: number, otherwise = low): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : otherwise;
/** Without signs that turn the letters of a whole line around, and without line breaks. */
export const cleanName = (value: unknown): string =>
  text(value, 80)
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .slice(0, 24) || 'Friend';
export const cleanChat = (value: unknown): string =>
  text(value, MOST_LETTERS * 2)
    .replace(/[^\P{Cc}\n]/gu, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MOST_LETTERS);
const oneOf = <T extends string>(value: unknown, all: readonly T[], otherwise: T): T => (all.includes(value as T) ? (value as T) : otherwise);

const COLOR = /^(#[\da-f]{3,8}|rgba?\([\d.,\s%]{5,40}\))$/i;
const color = (value: unknown, otherwise = '#ffe033') => (typeof value === 'string' && COLOR.test(value) ? value : otherwise);
const place = (value: unknown) => Math.round(number(value, -4000, 12_000, 0) * 10) / 10;
const point = (value: unknown): InkPoint | null => {
  if (!isObject(value)) return null;
  const { x, y, p } = value;
  return { x: place(x), y: place(y), ...(typeof p === 'number' ? { p: number(p, 0, 1) } : {}) };
};
const BRUSHES = MS_PAINT_BRUSHES.map(({ id }) => id);
const IMAGE = /^data:image\/(png|jpeg|webp|gif);base64,[a-z\d+/=]+$/i;

export function readAction(raw: unknown): PaintAction | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !raw.id || raw.id.length > 60) return null;
  const base = {
    id: raw.id,
    color: color(raw.color),
    size: number(raw.size, 0.5, 400, 6),
    ...(raw.opacity === undefined ? {} : { opacity: number(raw.opacity, 0.05, 1, 1) }),
  };
  const { kind } = raw;
  if (kind === 'pen' || kind === 'highlighter' || kind === 'eraser') {
    if (!Array.isArray(raw.points) || raw.points.length === 0) return null;
    const points = raw.points.slice(0, MOST_POINTS).map(point);
    if (points.some((value) => value === null)) return null;
    return {
      ...base,
      kind,
      points: points as InkPoint[],
      ...(raw.brushStyle ? { brushStyle: oneOf(raw.brushStyle, BRUSHES, 'brush') } : {}),
      ...(raw.fillColor ? { fillColor: color(raw.fillColor) } : {}),
    };
  }
  if (kind === 'text') {
    const written = text(raw.text, 4000);
    if (!written) return null;
    return {
      ...base,
      kind,
      text: written,
      x: place(raw.x),
      y: place(raw.y),
      fontSize: number(raw.fontSize, 8, 200, 40),
      bold: raw.bold === true,
      italic: raw.italic === true,
      underline: raw.underline === true,
      strikethrough: raw.strikethrough === true,
      align: oneOf(raw.align, ['left', 'center', 'right'], 'left'),
      bgFill: raw.bgFill === true,
      ...(raw.bgColor ? { bgColor: color(raw.bgColor) } : {}),
      ...(raw.lineStep ? { lineStep: number(raw.lineStep, 8, 400, 50) } : {}),
    } as TextAction;
  }
  if (kind === 'image') {
    const dataUrl = typeof raw.dataUrl === 'string' && raw.dataUrl.length <= MOST_IMAGE && IMAGE.test(raw.dataUrl) ? raw.dataUrl : '';
    return dataUrl ? { ...base, kind, dataUrl, x: place(raw.x), y: place(raw.y), w: number(raw.w, 4, 8000), h: number(raw.h, 4, 8000) } : null;
  }
  if (typeof kind === 'string' && isShapeTool(kind))
    return {
      ...base,
      kind,
      x1: place(raw.x1),
      y1: place(raw.y1),
      x2: place(raw.x2),
      y2: place(raw.y2),
      ...(raw.fillColor ? { fillColor: color(raw.fillColor) } : {}),
      ...(raw.fillMode ? { fillMode: text(raw.fillMode, 20) as ShapeAction['fillMode'] } : {}),
    };
  return null;
}
const readActions = (raw: unknown): PaintAction[] =>
  Array.isArray(raw)
    ? raw
        .slice(0, MOST_ACTIONS)
        .map(readAction)
        .filter((action) => action !== null)
    : [];

function readLecture(raw: unknown): Lecture | null {
  if (!isObject(raw)) return null;
  const kind = oneOf(raw.kind, ['file', 'youtube', 'link'], 'file');
  const key = text(raw.key, 2000);
  if (kind === 'youtube' && !/^[\w-]{6,20}$/.test(key)) return null;
  if (kind === 'link' && !/^https?:\/\//i.test(key)) return null;
  const size = number(raw.size, 0, 1e13);
  return {
    kind,
    key: kind === 'file' ? '' : key,
    title: text(raw.title, 300) || 'Lecture',
    duration: number(raw.duration, 0, 400_000),
    ...(size > 0 ? { size } : {}),
  };
}
const readStatus = (raw: Raw): Status => ({
  state: oneOf(raw.state, ['watching', 'apart', 'searching', 'waiting'], 'waiting'),
  drift: Math.round(number(raw.drift, -99_000, 99_000, 0)),
  isMuted: raw.isMuted === true,
  isOther: raw.isOther === true,
});
function readState(raw: unknown): PlayState | null {
  if (!isObject(raw) || typeof raw.position !== 'number' || typeof raw.at !== 'number') return null;
  return {
    nr: number(raw.nr, 0, 1e9),
    playing: raw.playing === true,
    position: number(raw.position, 0, 400_000),
    at: number(raw.at, 0, 1e15),
    rate: number(raw.rate, 0.25, 4, 1),
    by: text(raw.by, 40),
    ...(typeof raw.wish === 'string' ? { wish: raw.wish.slice(0, 40) } : {}),
    ...(raw.isLoading === true ? { isLoading: true } : {}),
  };
}
function readMembers(raw: unknown): Member[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, MOST_MEMBERS)
    .filter(isObject)
    .map((member) => ({
      id: text(member.id, 40),
      name: cleanName(member.name),
      color: Math.floor(number(member.color, 0, MOST_MEMBERS - 1)),
      isHost: member.isHost === true,
      isDirect: member.isDirect !== false,
      ...readStatus(member),
    }));
}

/** Null when it is not a message of this language. */
export function readMessage(raw: unknown): Message | null {
  if (!isObject(raw)) return null;
  const from = text(raw.from, 40);
  switch (raw.t) {
    case 'hello':
      return { t: 'hello', name: cleanName(raw.name), language: number(raw.language, 0, 1000) };
    case 'room':
      return {
        t: 'room',
        you: text(raw.you, 40),
        members: readMembers(raw.members),
        mode: oneOf(raw.mode, ['host', 'all'], 'host'),
        lecture: readLecture(raw.lecture),
        state: readState(raw.state),
      };
    case 'members':
      return { t: 'members', members: readMembers(raw.members) };
    case 'mode':
      return { t: 'mode', mode: oneOf(raw.mode, ['host', 'all'], 'host') };
    case 'lecture':
      return { t: 'lecture', lecture: readLecture(raw.lecture) };
    case 'state': {
      const state = readState(raw.state);
      return state && { t: 'state', state };
    }
    case 'wish':
      return {
        t: 'wish',
        id: text(raw.id, 40),
        what: oneOf(raw.what, ['play', 'pause', 'seek', 'speed', 'hold'], 'pause'),
        value: number(raw.value, -1, 100, 0),
        position: number(raw.position, 0, 400_000),
      };
    case 'ping':
      return { t: 'ping', a: number(raw.a, 0, 1e15) };
    case 'pong':
      return { t: 'pong', a: number(raw.a, 0, 1e15), b: number(raw.b, 0, 1e15) };
    case 'status':
      return { t: 'status', ...readStatus(raw) };
    case 'ink':
      return {
        t: 'ink',
        from,
        add: readActions(raw.add),
        remove: Array.isArray(raw.remove) ? raw.remove.slice(0, MOST_ACTIONS).map((id) => text(id, 60)) : [],
        ...(raw.isAll === true ? { isAll: true } : {}),
      };
    case 'live': {
      if (!isObject(raw.live)) return { t: 'live', from, live: null };
      const actions = readActions(raw.live.actions);
      return { t: 'live', from, live: { actions, ...(raw.live.from === undefined ? {} : { from: number(raw.live.from, 0, MOST_POINTS) }) } };
    }
    case 'cursor':
      return { t: 'cursor', from, x: place(raw.x), y: place(raw.y) };
    case 'chat': {
      const words = cleanChat(raw.text);
      return words ? { t: 'chat', from, id: text(raw.id, 40), text: words } : null;
    }
    case 'react':
      return REACTIONS.includes(raw.sign as string) ? { t: 'react', from, sign: raw.sign as string } : null;
    case 'bye':
      return { t: 'bye' };
    case 'away':
      return { t: 'away' };
    case 'no':
      return { t: 'no', why: oneOf(raw.why, ['full', 'version', 'removed'], 'full') };
    default:
      return null;
  }
}

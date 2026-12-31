import { calculateStreaks } from '../lib/storage';
import type { PlayerAppState } from '../types/player';
import { daysBetween, mondayOf, shiftDay, weekDays } from './calendar';
import { Playing } from './engine';
import { isId } from './me';
import { minutesOf } from './quests';
import type { Friend } from './types';

/**
 * A code with the numbers of one week. It goes from hand to hand, for example in a chat: there is no server.
 * Its last letters are a sum of everything before, so a changed or broken code is found.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const HEAD = 'SVP-';
const VERSION = 1;
const FIRST_WEEK = '2024-01-01';
const SEAL = 'smart-video-player-pro friends';
const SEAL_BYTES = 4;
const MOST_NAME = 18;
export const MOST_FRIENDS = 50;

function toLetters(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
      value &= (1 << bits) - 1;
    }
  }
  return bits > 0 ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}
function toBytes(letters: string): Uint8Array {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const letter of letters) {
    value = (value << 5) | ALPHABET.indexOf(letter);
    bits += 5;
    if (bits < 8) continue;
    out.push((value >>> (bits - 8)) & 255);
    bits -= 8;
    value &= (1 << bits) - 1;
  }
  return Uint8Array.from(out);
}

/** Two sums over the seal and the numbers. Not a secret, but no change by hand gets through. */
function seal(bytes: Uint8Array): Uint8Array {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (const byte of [...new TextEncoder().encode(SEAL), ...bytes]) {
    a = Math.imul(a ^ byte, 16777619);
    b = Math.imul(b ^ (a >>> 13) ^ byte, 0x85ebca6b);
  }
  const sum = (a ^ (b >>> 7)) >>> 0;
  return Uint8Array.from({ length: SEAL_BYTES }, (_, i) => (sum >>> (8 * i)) & 255);
}

const two = (value: number) => {
  const safe = Math.max(0, Math.min(65535, Math.round(value)));
  return [safe >> 8, safe & 255];
};

export function writeCode({ id, name, rating, minutes, streak, week }: Friend): string {
  const text = new TextEncoder();
  let short = name.trim().slice(0, MOST_NAME);
  while (text.encode(short).length > 40) short = short.slice(0, -1);
  const body = Uint8Array.from([
    VERSION,
    ...text.encode(id),
    ...two(rating),
    ...two(minutes),
    ...two(streak),
    ...two(daysBetween(FIRST_WEEK, week) / 7),
    ...text.encode(short),
  ]);
  return HEAD + toLetters(Uint8Array.from([...body, ...seal(body)]));
}

export type CodeProblem = 'none' | 'broken' | 'newer';

/** Reads a code out of any text, for example a whole message. */
export function readCode(text: string): { ok: true; friend: Friend } | { ok: false; problem: CodeProblem } {
  const letters = /SVP-([0-9A-Z]+)/i.exec(text.replace(/[\s*_~`]/g, ''))?.[1]?.toUpperCase();
  if (!letters) return { ok: false, problem: 'none' };
  // Words that follow the code directly do not belong to it: try shorter and shorter pieces
  for (let end = letters.length; end >= 24; end--) {
    const piece = letters.slice(0, end);
    if ([...piece].some((letter) => !ALPHABET.includes(letter))) continue;
    const bytes = toBytes(piece);
    const body = bytes.slice(0, -SEAL_BYTES);
    if (body.length < 15 || seal(body).some((byte, i) => byte !== bytes[bytes.length - SEAL_BYTES + i])) continue;
    if (body[0] > VERSION) return { ok: false, problem: 'newer' };
    const read = new TextDecoder();
    const number = (at: number) => body[at] * 256 + body[at + 1];
    const id = read.decode(body.slice(1, 7));
    if (!isId(id)) continue;
    const week = shiftDay(FIRST_WEEK, number(13) * 7);
    const name = read.decode(body.slice(15)).trim() || 'Friend';
    return { ok: true, friend: { id, name, rating: number(7), minutes: number(9), streak: number(11), week } };
  }
  return { ok: false, problem: 'broken' };
}

/** The student's own numbers of this week. */
export function myself(state: Playing, now: Date): Friend {
  const { game, dailyStats, settings } = state;
  const week = mondayOf(game.day);
  return {
    id: game.me,
    name: settings.profile.displayName || 'Me',
    rating: game.rating,
    minutes: Math.round(weekDays(week).reduce((sum, key) => sum + minutesOf(dailyStats[key]), 0)),
    streak: calculateStreaks(dailyStats, undefined, now, game.frozen).current,
    week,
  };
}

/** Adds a friend, or brings his numbers up to date. An older code never replaces a newer one. */
export function withFriend(state: PlayerAppState, friend: Friend): PlayerAppState {
  const { game } = state;
  if (!game || friend.id === game.me) return state;
  const old = game.friends.find(({ id }) => id === friend.id);
  if (old && (old.week > friend.week || (old.week === friend.week && old.minutes > friend.minutes))) return state;
  const friends = old ? game.friends.map((f) => (f.id === friend.id ? friend : f)) : [...game.friends, friend].slice(-MOST_FRIENDS);
  return { ...state, game: { ...game, friends } };
}
export const withoutFriend = (state: PlayerAppState, id: string): PlayerAppState =>
  state.game ? { ...state, game: { ...state.game, friends: state.game.friends.filter((friend) => friend.id !== id) } } : state;

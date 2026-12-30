import { ERAS, Rank, rankAt, RANKS, START_RATING } from './ranks';

/** One rank on the way of a student. */
export interface Stop {
  rank: Rank;
  isReached: boolean;
  isNow: boolean;
  /** The first day with this rank, when the history knows it. */
  day?: string;
  /** So many points are missing. 0 when it is reached. */
  left: number;
}
export interface Land {
  era: number;
  isOpen: boolean;
  stops: Stop[];
}

/** The seven lands with their three ranks. */
export function landsOf(rating: number, best: number, history: [day: string, rating: number][]): Land[] {
  const now = rankAt(rating).id;
  const stops = RANKS.map((rank): Stop => ({
    rank,
    isReached: best >= rank.from,
    isNow: rank.id === now,
    day: history.find(([, then]) => then >= rank.from)?.[0],
    left: Math.max(0, rank.from - rating),
  }));
  return ERAS.map((_, era) => {
    const own = stops.filter(({ rank }) => rank.era === era);
    return { era, isOpen: own[0].isReached, stops: own };
  });
}

/** How much of the road from the rank of today to the next one is done, from 0 to 1. The last road goes from star to star. */
export function partOfRoad(rating: number): number {
  const now = rankAt(rating);
  const next = RANKS[RANKS.findIndex(({ id }) => id === now.id) + 1];
  if (!next) return now.part;
  const from = Math.max(RANKS.find(({ id }) => id === now.id)!.from, Math.min(START_RATING, next.from));
  return Math.max(0, Math.min(1, (rating - from) / (next.from - from)));
}

/* ---------- The shape of a land ---------- */

export interface Point {
  x: number;
  y: number;
}
/** A piece of road: from one point to another, with a bend to the side in between. */
export interface Curve {
  from: Point;
  /** The height at which it crosses the land. */
  bend: number;
  /** How flat it is there. With more of it, the road leaves the badges straight down, and the names have more room. */
  flat: number;
  to: Point;
}
export interface Place extends Point {
  top: number;
  height: number;
  isLeft: boolean;
}
export interface Shape {
  width: number;
  height: number;
  isNarrow: boolean;
  /** One of the smallest phones. */
  isTiny: boolean;
  /** Above it is the sky, below it the ground. */
  horizon: number;
  /** The size of a badge. */
  size: number;
  /** How tall Taara is, and how far below the edge of a badge she may stand. */
  tall: number;
  clear: number;
  /** Where the ground of every rank begins. */
  grounds: number[];
  places: Place[];
  gate: Point;
  /** From the gate to the first rank, to the second, to the third, and out of the land. */
  roads: Curve[];
}

const NARROW = 620;
const TINY = 330;

/**
 * Every rank has a line of its own. The road swings from side to side, and there is more room where the student stands.
 * `isAtTheTop`: the last badge shows Krishna. Nobody stands in front of him: Taara sits at his feet.
 */
export function shapeOf(width: number, nowAt = -1, isAtTheTop = false): Shape {
  const isNarrow = width < NARROW;
  const isTiny = width < TINY;
  const horizon = isNarrow ? 168 : 236;
  const row = isTiny ? 172 : isNarrow ? 150 : 182;
  const tall = isNarrow ? 72 : 112;
  const clear = isAtTheTop ? tall + 12 : 34;
  const extra = (isNarrow ? 58 : 62) + clear;
  // Some road between the gate and the first badge
  const landing = isNarrow ? 18 : 28;
  const size = isNarrow ? Math.round(Math.min(118, width * 0.33)) : 156;
  const inset = isNarrow ? size / 2 + 9 : Math.max(size / 2 + 26, width * 0.17);
  const right = width - inset;
  const grounds: number[] = [];
  let top = horizon;
  const places = [0, 1, 2].map((i): Place => {
    grounds.push(top);
    if (i === 0) top += landing;
    const place = { x: i === 1 ? inset : right, y: top + row / 2 + (isNarrow ? 4 : 8), top, height: row, isLeft: i === 1 };
    top += row + (i === nowAt ? extra : 0);
    return place;
  });
  const flat = isNarrow ? 16 : 62;
  const height = top + (isNarrow ? 14 : 18);
  const gate = { x: right, y: horizon };
  const out = { x: right, y: height + 12 };
  return {
    width,
    height,
    isNarrow,
    isTiny,
    horizon,
    size,
    tall,
    clear,
    grounds,
    places,
    gate,
    roads: [
      { from: gate, bend: (gate.y + places[0].y) / 2, flat: 0, to: places[0] },
      { from: places[0], bend: grounds[1], flat, to: places[1] },
      { from: places[1], bend: grounds[2], flat, to: places[2] },
      { from: places[2], bend: (places[2].y + out.y) / 2, flat: 0, to: out },
    ],
  };
}

export const pathOf = ({ from, bend, flat, to }: Curve): string => {
  const n = (value: number) => Math.round(value * 10) / 10;
  return `M${n(from.x)} ${n(from.y)}C${n(from.x)} ${n(bend + flat)} ${n(to.x)} ${n(bend - flat)} ${n(to.x)} ${n(to.y)}`;
};

const SAMPLES = 48;
const at = ({ from, bend, flat, to }: Curve, t: number): Point => {
  const u = 1 - t;
  const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: (a + b) * from.x + (c + d) * to.x, y: a * from.y + b * (bend + flat) + c * (bend - flat) + d * to.y };
};
const piecesOf = (curve: Curve) => {
  const points = Array.from({ length: SAMPLES + 1 }, (_, i) => at(curve, i / SAMPLES));
  return { points, lengths: points.slice(1).map((point, i) => Math.hypot(point.x - points[i].x, point.y - points[i].y)) };
};
const sum = (numbers: number[]) => numbers.reduce((all, number) => all + number, 0);

/** The point after this part of its length, from 0 to 1, and to which side the road goes there. */
export function pointOn(curve: Curve, part: number): Point & { side: number } {
  const { points, lengths } = piecesOf(curve);
  let left = Math.max(0, Math.min(1, part)) * sum(lengths);
  for (let i = 0; i < SAMPLES; i++) {
    if (left <= lengths[i] || i === SAMPLES - 1) {
      const t = Math.min(1, left / (lengths[i] || 1));
      const [a, b] = [points[i], points[i + 1]];
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, side: Math.sign(Math.round(b.x - a.x)) };
    }
    left -= lengths[i];
  }
  return { ...curve.to, side: 0 };
}

/** Where the student stands on the road after a rank: at the badge with `part` 0, nearly at the next one with 1. Never on a badge. */
export function standOn({ roads, size, clear }: Shape, nr: number, part: number): number {
  const length = sum(piecesOf(roads[nr]).lengths);
  const isLast = nr === roads.length - 1;
  const near = (size / 2 + clear) / length;
  const far = 1 - (isLast ? 34 : size / 2 + 26) / length;
  return near + Math.max(0, far - near) * part;
}

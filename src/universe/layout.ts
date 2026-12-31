import { randomFrom } from '../game/calendar';

/** Everything has its place in a plane without an end. One unit is one pixel at zoom 1. */
export interface Spot {
  x: number;
  y: number;
}
/** The stars of a playlist, along the way from its first to its last lecture. Places are measured from its middle. */
export interface Constellation {
  stars: Spot[];
  /** Everything of it is inside a circle of this size. */
  radius: number;
}

export const STAR = 13;
/** The rank of the student is the sun in the middle. */
export const SUN = 132;
const STEP = 74;
const ARM = 78;
/** Up to so many lectures wander like the Great Bear. More of them turn around a middle, like a galaxy. */
const WANDERERS = 11;
/** Of so many ways through the stars, the one that needs the least room is taken. */
const WAYS = 40;
const BETWEEN = 74;

const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
const side = (a: Spot, b: Spot, p: Spot) => Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
const isCrossing = (a: Spot, b: Spot, c: Spot, d: Spot) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

/** Moves the stars, so that the middle of the smallest box around them is at 0. */
function centred(spots: readonly Spot[]): Spot[] {
  const xs = spots.map((spot) => spot.x);
  const ys = spots.map((spot) => spot.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  return spots.map((spot) => ({ x: spot.x - x, y: spot.y - y }));
}
const reach = (spots: readonly Spot[]) => Math.max(...spots.map((spot) => Math.hypot(spot.x, spot.y)));

/** One way from star to star. Null when it runs into itself. */
function walk(count: number, random: () => number): Spot[] | null {
  const spots: Spot[] = [{ x: 0, y: 0 }];
  let heading = random() * 2 * Math.PI;
  while (spots.length < count) {
    const from = spots[spots.length - 1];
    heading += (random() < 0.5 ? 1 : -1) * (0.3 + random() * 1.35);
    const step = STEP * (0.95 + random() * 0.5);
    const next = { x: from.x + Math.cos(heading) * step, y: from.y + Math.sin(heading) * step };
    if (spots.some((spot) => distance(spot, next) < STEP * 0.92)) return null;
    for (let i = 0; i + 2 < spots.length; i++) if (isCrossing(spots[i], spots[i + 1], from, next)) return null;
    spots.push(next);
  }
  return spots;
}

function wander(count: number, random: () => number): Spot[] {
  let best: Spot[] | null = null;
  for (let found = 0, trial = 0; found < WAYS && trial < 4000; trial++) {
    const spots = walk(count, random);
    if (!spots) continue;
    found += 1;
    const own = centred(spots);
    if (!best || reach(own) < reach(best)) best = own;
  }
  return best ?? spiral(count, random);
}

function spiral(count: number, random: () => number): Spot[] {
  const turn = random() * 2 * Math.PI;
  const way = random() < 0.5 ? 1 : -1;
  const squash = 0.8 + random() * 0.2;
  const tilt = random() * Math.PI;
  const spots: Spot[] = [];
  let angle = 0;
  for (let i = 0; i < count; i++) {
    const r = STEP * 0.62 + (ARM * angle) / (2 * Math.PI);
    const x = Math.cos(turn + way * angle) * r + (random() - 0.5) * 13;
    const y = (Math.sin(turn + way * angle) * r + (random() - 0.5) * 13) * squash;
    spots.push({ x: x * Math.cos(tilt) - y * Math.sin(tilt), y: x * Math.sin(tilt) + y * Math.cos(tilt) });
    angle += STEP / squash / Math.hypot(r, ARM / 6);
  }
  return spots;
}

/** The shape of a playlist. It depends only on its ID, so it looks the same every day. */
export function constellationOf(id: string, count: number): Constellation {
  const random = randomFrom(`stars ${id}`);
  const stars = centred(count <= WANDERERS ? wander(Math.max(1, count), random) : spiral(count, random));
  return { stars, radius: reach(stars) + STAR * 3.6 };
}

interface Circle extends Spot {
  r: number;
}

/** How far one has to go from the sun in this direction until a circle of this size has room. */
function firstRoom(way: Spot, r: number, placed: readonly Circle[]): number {
  const length = way.x ** 2 + way.y ** 2;
  const blocked: [from: number, to: number][] = [];
  for (const other of placed) {
    const along = way.x * other.x + way.y * other.y;
    const inside = along ** 2 - length * (other.x ** 2 + other.y ** 2 - (other.r + r + BETWEEN) ** 2);
    if (inside <= 0) continue;
    const root = Math.sqrt(inside);
    if (along + root > 0) blocked.push([(along - root) / length, (along + root) / length]);
  }
  blocked.sort(([a], [b]) => a - b);
  let away = 0;
  for (const [from, to] of blocked) {
    if (from > away) break;
    away = Math.max(away, to);
  }
  return away;
}

/**
 * Puts every constellation around the sun, as near as it goes, without two of them touching. The first ones are nearest.
 * `wide` is the shape of the screen: more than 1 for a computer, less than 1 for a phone that is held upright.
 */
export function placeAround(radii: readonly number[], wide = 1.25): Spot[] {
  const placed: Circle[] = [{ x: 0, y: 0, r: SUN }];
  const ways = 48;
  return radii.map((r, i) => {
    let best: Spot = { x: 0, y: 0 };
    let least = Infinity;
    for (let k = 0; k < ways; k++) {
      // Golden angle: neighbours of the list do not stand side by side
      const turn = ((k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * 2 * Math.PI) / ways;
      const angle = -Math.PI / 2 + i * 2.399963 + turn;
      const way = { x: Math.cos(angle) * Math.sqrt(wide), y: Math.sin(angle) / Math.sqrt(wide) };
      const away = firstRoom(way, r, placed);
      const cost = away * (1 + Math.abs(turn) * 0.05);
      if (cost >= least) continue;
      least = cost;
      best = { x: way.x * away, y: way.y * away };
    }
    placed.push({ ...best, r });
    return best;
  });
}

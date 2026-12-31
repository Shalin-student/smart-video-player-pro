import { LOOK_HEIGHT, LOOK_WIDTH } from './board';

/** Smallest and largest face, in dots of the small picture. */
const SMALLEST = 22;
const LARGEST = LOOK_HEIGHT * 0.8;
const NEXT_SIZE = 1.15;
const NEXT_PLACE = 0.12;
/** A face that looks to the front reaches 25 and more, one that looks to the side almost never 2. */
const SURE = 8;
/** A living face never looks the same after a few seconds. A photo on a slide does. */
const STILL = 2.5;

interface Hit {
  x: number;
  y: number;
  size: number;
  score: number;
}

/**
 * Finds faces that look to the front, on the student's own computer.
 * Method and data: "pico" by Nenad Markus, MIT licence (public/licenses/pico.txt).
 */
export class FaceFinder {
  private readonly depth: number;
  private readonly leaves: number;
  private readonly trees: number;
  /** Which two dots a step of a tree compares. */
  private readonly steps: Int8Array;
  private readonly scores: Float32Array;
  private readonly limits: Float32Array;
  private last: Uint8Array | null = null;

  constructor(data: ArrayBuffer) {
    const view = new DataView(data);
    this.depth = view.getInt32(8, true);
    this.trees = view.getInt32(12, true);
    this.leaves = 1 << this.depth;
    this.steps = new Int8Array(this.trees * this.leaves * 4);
    this.scores = new Float32Array(this.trees * this.leaves);
    this.limits = new Float32Array(this.trees);
    let at = 16;
    for (let tree = 0; tree < this.trees; tree++) {
      for (let i = 4; i < this.leaves * 4; i++) this.steps[tree * this.leaves * 4 + i] = view.getInt8(at++);
      for (let i = 0; i < this.leaves; i++, at += 4) this.scores[tree * this.leaves + i] = view.getFloat32(at, true);
      this.limits[tree] = view.getFloat32(at, true);
      at += 4;
    }
  }

  /** Does somebody look to the front? Give it one picture after the other. */
  looksAtUs(grey: Uint8Array): boolean {
    const { last } = this;
    const found = this.people(grey).some((face) => !last || this.change(face, grey, last) > STILL);
    this.last = grey.slice();
    return found;
  }

  /** Every face that is sure enough, the surest first. */
  private people(grey: Uint8Array): Hit[] {
    const hits: Hit[] = [];
    for (let size = SMALLEST; size <= LARGEST; size *= NEXT_SIZE) {
      const step = Math.max(1, Math.floor(size * NEXT_PLACE));
      const edge = Math.floor(size / 2 + 1);
      for (let y = edge; y <= LOOK_HEIGHT - edge; y += step)
        for (let x = edge; x <= LOOK_WIDTH - edge; x += step) {
          const score = this.score(grey, x, y, size);
          if (score > 0) hits.push({ x, y, size, score });
        }
    }
    hits.sort((a, b) => b.score - a.score);
    // A real face is found many times, at places next to each other: they are added up
    const faces: Hit[] = [];
    for (const hit of hits) {
      const same = faces.find((face) => overlap(face, hit) > 0.2);
      if (same) same.score += hit.score;
      else faces.push({ ...hit });
    }
    return faces.filter((face) => face.score > SURE);
  }

  private score(grey: Uint8Array, x: number, y: number, size: number): number {
    const { steps, scores, limits, trees, leaves, depth } = this;
    const column = x * 256;
    const row = y * 256;
    let sum = 0;
    for (let tree = 0, first = 0; tree < trees; tree++, first += leaves * 4) {
      let node = 1;
      for (let level = 0; level < depth; level++) {
        const step = first + node * 4;
        const a = grey[((row + steps[step] * size) >> 8) * LOOK_WIDTH + ((column + steps[step + 1] * size) >> 8)];
        const b = grey[((row + steps[step + 2] * size) >> 8) * LOOK_WIDTH + ((column + steps[step + 3] * size) >> 8)];
        node = 2 * node + (a <= b ? 1 : 0);
      }
      sum += scores[tree * leaves + node - leaves];
      if (sum <= limits[tree]) return -1;
    }
    return sum - limits[trees - 1];
  }

  private change({ x, y, size }: Hit, now: Uint8Array, before: Uint8Array): number {
    const half = Math.floor(size / 2);
    let sum = 0;
    let dots = 0;
    for (let row = Math.max(0, y - half); row < Math.min(LOOK_HEIGHT, y + half); row++)
      for (let at = row * LOOK_WIDTH + Math.max(0, x - half), end = row * LOOK_WIDTH + Math.min(LOOK_WIDTH, x + half); at < end; at++) {
        sum += Math.abs(now[at] - before[at]);
        dots += 1;
      }
    return dots > 0 ? sum / dots : 0;
  }
}

function overlap(a: Hit, b: Hit): number {
  const side = (p: number, q: number) => Math.max(0, Math.min(p + a.size / 2, q + b.size / 2) - Math.max(p - a.size / 2, q - b.size / 2));
  const both = side(a.x, b.x) * side(a.y, b.y);
  return both / (a.size ** 2 + b.size ** 2 - both);
}

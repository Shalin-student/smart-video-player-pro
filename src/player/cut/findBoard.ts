import { LOOK_H, LOOK_W } from './frame';

/** A part of a picture. All numbers go from 0 to 1, so they fit the small and the large copy of it. */
export interface Part {
  x: number;
  y: number;
  w: number;
  h: number;
}

const BLOCK = 10;
const COLS = LOOK_W / BLOCK;
const ROWS = LOOK_H / BLOCK;
/** So far a point has to be from the colour behind it to count as writing. */
const INK = 26;
const INK_POINTS = 3;
/** Neighbours of the same surface: the light on it may change slowly. */
const SAME_GROUND = 14;
const BLACK = 28;
/** A closer look than this helps nobody. */
const SMALLEST = 0.42;
const WHOLE = 0.9;

export const WHOLE_PICTURE: Part = { x: 0, y: 0, w: 1, h: 1 };

interface Look {
  /** Colour behind the writing, three numbers for each block. */
  ground: Int16Array;
  ink: Uint8Array;
  /** Letters change between ink and board in both directions, the straight edge of a surface only in one. */
  turns: Uint8Array;
}

function lookAt(rgba: Uint8ClampedArray): Look {
  const count = COLS * ROWS;
  const look: Look = { ground: new Int16Array(count * 3), ink: new Uint8Array(count), turns: new Uint8Array(count) };
  const size = BLOCK * BLOCK;
  const light = new Int16Array(size);
  const sorted = new Int16Array(size);
  const isInk = new Uint8Array(size);
  for (let block = 0; block < count; block++) {
    const left = (block % COLS) * BLOCK;
    const top = Math.floor(block / COLS) * BLOCK;
    const at = (i: number) => ((top + Math.floor(i / BLOCK)) * LOOK_W + left + (i % BLOCK)) * 4;
    for (let i = 0; i < size; i++) {
      const p = at(i);
      light[i] = (rgba[p] * 2 + rgba[p + 1] * 5 + rgba[p + 2]) >> 3;
    }
    sorted.set(light);
    sorted.sort();
    const middle = sorted[size >> 1];
    const sum = [0, 0, 0];
    let same = 0;
    for (let i = 0; i < size; i++) {
      if (Math.abs(light[i] - middle) > 10) continue;
      const p = at(i);
      for (let c = 0; c < 3; c++) sum[c] += rgba[p + c];
      same += 1;
    }
    const ground = sum.map((value) => value / same);
    look.ground.set(ground, block * 3);
    let points = 0;
    for (let i = 0; i < size; i++) {
      const p = at(i);
      isInk[i] = ground.some((value, c) => Math.abs(rgba[p + c] - value) > INK) ? 1 : 0;
      points += isInk[i];
    }
    let across = 0;
    let down = 0;
    for (let i = 0; i < size; i++) {
      if (i % BLOCK > 0 && isInk[i] !== isInk[i - 1]) across += 1;
      if (i >= BLOCK && isInk[i] !== isInk[i - BLOCK]) down += 1;
    }
    look.ink[block] = points;
    look.turns[block] = Math.min(across, down);
  }
  return look;
}

/** Black bars around the picture, in dots: left, top, right, bottom. */
function blackBars(rgba: Uint8ClampedArray): [number, number, number, number] {
  /** How much of a line is not black. */
  const bright = (line: number, across: boolean): number => {
    const length = across ? LOOK_W : LOOK_H;
    let count = 0;
    for (let i = 0; i < length; i++) {
      const at = (across ? line * LOOK_W + i : i * LOOK_W + line) * 4;
      if (Math.max(rgba[at], rgba[at + 1], rgba[at + 2]) > BLACK) count += 1;
    }
    return count / length;
  };
  const reach = (across: boolean, step: 1 | -1): number => {
    const lines = across ? LOOK_H : LOOK_W;
    let line = step > 0 ? 0 : lines - 1;
    let size = 0;
    while (size < lines * 0.4 && bright(line, across) < 0.005) {
      line += step;
      size += 1;
    }
    // A real bar ends at a bright line. Otherwise it is only the empty edge of a black board
    return size > 0 && Math.max(bright(line, across), bright(line + step, across)) > 0.4 ? size : 0;
  };
  return [reach(false, 1), reach(true, 1), reach(false, -1), reach(true, -1)];
}

/** Numbers the blocks that hang together, from 1 on. Blocks with another number than 0 are left alone. Returns the sizes. */
function group(marks: Int32Array, together: (a: number, b: number) => boolean, corners: boolean): number[] {
  const sizes: number[] = [];
  const queue: number[] = [];
  for (let start = 0; start < marks.length; start++) {
    if (marks[start] !== 0) continue;
    const mark = sizes.push(0);
    marks[start] = mark;
    queue.push(start);
    while (queue.length > 0) {
      const now = queue.pop()!;
      sizes[mark - 1] += 1;
      forNeighbours(now, (next, corner) => {
        if (marks[next] !== 0 || (corner && !corners) || !together(now, next)) return;
        marks[next] = mark;
        queue.push(next);
      });
    }
  }
  return sizes;
}

function forNeighbours(block: number, run: (next: number, corner: boolean) => void): void {
  const col = block % COLS;
  const row = Math.floor(block / COLS);
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++)
      if ((dx !== 0 || dy !== 0) && col + dx >= 0 && col + dx < COLS && row + dy >= 0 && row + dy < ROWS)
        run(block + dy * COLS + dx, dx !== 0 && dy !== 0);
}

/**
 * Finds the part of a lecture picture with the writing: without black bars, without the empty part of the board, and
 * without the teacher when he stands next to it. In doubt it keeps more, because nothing written may get lost.
 *
 * `still` marks blocks that look the same during the whole lecture, like a title bar or a logo. They are no writing.
 */
export function findBoard(rgba: Uint8ClampedArray, still?: Uint8Array): Part {
  const bars = blackBars(rgba).map((dots) => dots / BLOCK);
  /** Where the picture really begins and ends, and the blocks that are completely inside. */
  const edge = { left: bars[0], top: bars[1], right: COLS - bars[2], bottom: ROWS - bars[3] };
  const area = { left: Math.ceil(edge.left), top: Math.ceil(edge.top), right: Math.floor(edge.right) - 1, bottom: Math.floor(edge.bottom) - 1 };
  const width = area.right - area.left + 1;
  const height = area.bottom - area.top + 1;
  if (width < COLS * 0.2 || height < ROWS * 0.2) return WHOLE_PICTURE;
  const inside: Part = { x: edge.left / COLS, y: edge.top / ROWS, w: (edge.right - edge.left) / COLS, h: (edge.bottom - edge.top) / ROWS };
  const colOf = (block: number) => block % COLS;
  const rowOf = (block: number) => Math.floor(block / COLS);
  const isOut = (block: number) => colOf(block) < area.left || colOf(block) > area.right || rowOf(block) < area.top || rowOf(block) > area.bottom;

  const { ground, ink, turns } = lookAt(rgba);
  const sameGround = (a: number, b: number) => {
    for (let c = 0; c < 3; c++) if (Math.abs(ground[a * 3 + c] - ground[b * 3 + c]) > SAME_GROUND) return false;
    return true;
  };
  const surfaces = new Int32Array(COLS * ROWS).map((_, block) => (isOut(block) ? -1 : 0));
  const sizes = group(surfaces, sameGround, false);
  const board = sizes.indexOf(Math.max(...sizes)) + 1;
  if (sizes[board - 1] < width * height * 0.22) return inside;

  // Everything that has another colour: the teacher, the wall, headings with their own background, pictures, logos
  const things = surfaces.map((surface) => (surface > 0 && surface !== board ? 0 : -1));
  const count = group(things, () => true, true).length;
  const atEdge = new Set<number>();
  things.forEach((thing, block) => {
    const [col, row] = [colOf(block), rowOf(block)];
    if (thing > 0 && (col === area.left || col === area.right || row === area.top || row === area.bottom)) atEdge.add(thing);
  });

  const teacher = new Uint8Array(COLS * ROWS);
  for (let thing = 1; thing <= count; thing++) if (atEdge.has(thing)) markTeacher(teacher, things, thing, surfaces, turns, area);

  const found = { left: COLS, top: ROWS, right: -1, bottom: -1 };
  for (let block = 0; block < things.length; block++) {
    if (isOut(block) || teacher[block] || still?.[block]) continue;
    const thing = things[block];
    let byTeacher = false;
    let byEdge = atEdge.has(thing);
    forNeighbours(block, (next) => {
      if (teacher[next]) byTeacher = true;
      if (atEdge.has(things[next])) byEdge = true;
    });
    if (byTeacher) continue;
    // Next to a wall, a frame or a bar only real letters count, not the straight edge itself
    const isContent = byEdge ? turns[block] >= 4 : thing > 0 || ink[block] >= INK_POINTS;
    if (!isContent) continue;
    found.left = Math.min(found.left, colOf(block));
    found.right = Math.max(found.right, colOf(block));
    found.top = Math.min(found.top, rowOf(block));
    found.bottom = Math.max(found.bottom, rowOf(block));
  }
  if (found.right < 0) return inside;

  const [x, w] = around(found.left, found.right, edge.left, edge.right, COLS);
  const [y, h] = around(found.top, found.bottom, edge.top, edge.bottom, ROWS);
  return w > inside.w * WHOLE && h > inside.h * WHOLE ? inside : { x, y, w, h };
}

/**
 * A bit of empty board around the writing, and never smaller than useful. More room comes from the right and from below,
 * where the teacher has not written yet. Start and size, from 0 to 1.
 */
function around(from: number, to: number, first: number, last: number, blocks: number): [number, number] {
  const smallest = (last - first) * SMALLEST;
  const start = Math.max(first, from - 1.3);
  const end = Math.min(last, Math.max(to + 2.3, start + smallest));
  const low = Math.max(first, Math.min(start, end - smallest));
  return [low / blocks, (end - low) / blocks];
}

/**
 * A person is cut off by the lower edge of the picture and stands high above it. So does a camera window in the corner,
 * or a wall next to the board. A strip along the lower edge is none, and also not a coloured box with writing.
 */
function markTeacher(
  teacher: Uint8Array,
  things: Int32Array,
  thing: number,
  surfaces: Int32Array,
  turns: Uint8Array,
  area: { left: number; top: number; right: number; bottom: number }
): void {
  const rows = area.bottom - area.top + 1;
  const cols = area.right - area.left + 1;
  /** How high it stands in each column. */
  const high = (col: number): number => {
    const { bottom } = area;
    if (things[bottom * COLS + col] !== thing && things[(bottom - 1) * COLS + col] !== thing) return 0;
    let top = bottom;
    while (top > area.top && (things[(top - 1) * COLS + col] === thing || (top - 2 >= area.top && things[(top - 2) * COLS + col] === thing)))
      top -= 1;
    return bottom - top + 1;
  };
  const heights = Array.from({ length: cols }, (_, i) => high(area.left + i));
  // Where wall or floor go on below the whole board, only what stands higher than that is a person
  const reached = heights.filter((height) => height > 0).sort((a, b) => a - b);
  const floor = reached.length > cols * 0.9 ? Math.min(rows * 0.45, reached[Math.floor(cols * 0.3)]) : 0;
  const isTall = (col: number) => heights[col - area.left] >= floor + rows * 0.18;
  for (let from = area.left; from <= area.right; from++) {
    if (!isTall(from)) continue;
    let to = from;
    while (to < area.right && isTall(to + 1)) to += 1;
    // Shoulders and arms go down to the side
    for (let more = 0; more < 5 && from > area.left && heights[from - 1 - area.left] > floor && !isTall(from - 1); more++) from -= 1;
    for (let more = 0; more < 5 && to < area.right && heights[to + 1 - area.left] > floor && !isTall(to + 1); more++) to += 1;
    let top = area.bottom;
    for (let col = from; col <= to; col++) top = Math.min(top, area.bottom - high(col) + 1);
    const own: number[] = [];
    for (let row = top; row <= area.bottom; row++)
      for (let col = from; col <= to; col++) if (things[row * COLS + col] === thing) own.push(row * COLS + col);
    const colours = new Map<number, number>();
    for (const block of own) colours.set(surfaces[block], (colours.get(surfaces[block]) ?? 0) + 1);
    const isBox = own.length > (to - from + 1) * (area.bottom - top + 1) * 0.88 && Math.max(...colours.values()) > own.length * 0.6;
    // Its own outline is no writing
    const letters = own.filter((block) => {
      let inside = true;
      forNeighbours(block, (next) => (inside &&= things[next] === thing));
      return inside && turns[block] >= 4;
    }).length;
    if (to - from + 1 <= cols * 0.6 && !(isBox && letters >= 6)) for (const block of own) teacher[block] = 1;
    from = to;
  }
}

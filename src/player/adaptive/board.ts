/** Every picture is made this small before anything is looked at. Handwriting is still one or two dots wide. */
export const LOOK_WIDTH = 480;
export const LOOK_HEIGHT = 270;

const BLOCK = 10;
const COLUMNS = LOOK_WIDTH / BLOCK;
const ROWS = LOOK_HEIGHT / BLOCK;
const BLOCKS = COLUMNS * ROWS;
const DOTS = LOOK_WIDTH * LOOK_HEIGHT;

/** Brightness of every dot of a small picture. */
export function toGrey(rgba: Uint8ClampedArray, grey: Uint8Array): void {
  for (let at = 0, i = 0; at < DOTS; at++, i += 4) grey[at] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
}

/** Pictures brighter than this show a light board with dark ink. */
const LIGHT = 118;
/** So much darker or lighter than the board is ink. */
const INK = 18;
/** A line is never thicker than this. Everything wider is a person or a picture. */
const THICK = 5;
/** So different from the board means that somebody stands in front of it. */
const COVERED = 11;
/** After so many looks without any change, the thing in front of the board is the new board. */
const NEW_BOARD = 12;

/* What is known about one dot of the board */
const UNKNOWN = 0;
const EMPTY = 1;
/** A thin line where the board was empty before. It counts as writing when it is still there at the next look. */
const NEW_LINE = 2;
/** A thin line of unknown age. */
const SEEN_LINE = 3;
/** Seen at least twice: it belongs to the board. */
const LINE = 4;
/** Belonged to the board and looks empty now. The next look decides. */
const FADING = 5;

/** In a block with a person, lines come and go all the time. More than this per look, and the block is left out. */
const RESTLESS = 3;

/**
 * Finds out how much was written on the board between two looks at the picture.
 *
 * It remembers for every dot whether the board was empty there. A teacher who walks through the picture covers
 * dots and leaves them again as they were. Only writing makes thin lines that stay where the board was empty.
 */
export class BoardReader {
  /** Brightness of the board without ink, per block. */
  private readonly board = new Float32Array(BLOCKS);
  private readonly other = new Float32Array(BLOCKS);
  private readonly otherFor = new Uint8Array(BLOCKS);
  private readonly memory = new Uint8Array(DOTS);
  private readonly restless = new Float32Array(BLOCKS);
  private readonly now = new Float32Array(BLOCKS);
  /** Somebody stands here, or right next to it. */
  private readonly busy = new Uint8Array(BLOCKS);
  private readonly ink = new Uint8Array(DOTS);
  private readonly count = new Uint16Array(64);
  private started = false;
  private changedBefore = false;

  /** Dots of new writing that came with the look before this one. */
  look(picture: Uint8Array): number {
    this.measure(picture);
    if (!this.started) {
      this.started = true;
      this.startAgain();
    }
    const hidden = this.updateBoard();
    // Another camera or a new page with other colours: begin with an empty memory
    const changed = hidden > 0.55;
    if (changed && this.changedBefore) this.startAgain();
    this.changedBefore = changed;
    return this.compare();
  }

  /** The brightness of the board in each block, and the dots that differ from it. */
  private measure(picture: Uint8Array): void {
    const { count, now, ink } = this;
    // Ink is lighter than a dark board and darker than a light one. So even a block full of ink shows its board
    let sum = 0;
    for (let at = 0; at < DOTS; at += 97) sum += picture[at];
    const rank = BLOCK * BLOCK * (sum / Math.ceil(DOTS / 97) < LIGHT ? 0.32 : 0.68);
    for (let row = 0, block = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++, block++) {
        count.fill(0);
        const first = row * BLOCK * LOOK_WIDTH + column * BLOCK;
        for (let y = 0; y < BLOCK; y++) for (let x = 0, at = first + y * LOOK_WIDTH; x < BLOCK; x++, at++) count[picture[at] >> 2] += 1;
        let level = 0;
        for (let seen = count[0]; seen <= rank;) seen += count[++level];
        const middle = level * 4 + 2;
        now[block] = middle;
        for (let y = 0; y < BLOCK; y++)
          for (let x = 0, at = first + y * LOOK_WIDTH; x < BLOCK; x++, at++) ink[at] = Math.abs(picture[at] - middle) > INK ? 1 : 0;
      }
    }
  }

  private startAgain(): void {
    this.board.set(this.now);
    this.otherFor.fill(0);
    this.memory.fill(UNKNOWN);
    this.restless.fill(0);
  }

  private isCovered(block: number): boolean {
    return Math.abs(this.now[block] - this.board[block]) > COVERED;
  }

  /** Follows slow changes of the light. Returns which part of the board cannot be seen. */
  private updateBoard(): number {
    const { board, now, other, otherFor } = this;
    let hidden = 0;
    for (let block = 0; block < BLOCKS; block++) {
      if (!this.isCovered(block)) {
        board[block] += (now[block] - board[block]) / 6;
        otherFor[block] = 0;
        continue;
      }
      hidden += 1;
      if (otherFor[block] > 0 && Math.abs(now[block] - other[block]) <= 4) otherFor[block] += 1;
      else otherFor[block] = 1;
      other[block] = now[block];
      if (otherFor[block] < NEW_BOARD) continue;
      board[block] = now[block];
      otherFor[block] = 0;
      this.forget(block);
    }
    return hidden / BLOCKS;
  }

  private forget(block: number): void {
    const first = Math.floor(block / COLUMNS) * BLOCK * LOOK_WIDTH + (block % COLUMNS) * BLOCK;
    for (let y = 0; y < BLOCK; y++) this.memory.fill(UNKNOWN, first + y * LOOK_WIDTH, first + y * LOOK_WIDTH + BLOCK);
  }

  /** Thin in at least one direction: on both sides, the board is only a few dots away. */
  private isLine(at: number): boolean {
    const { ink } = this;
    for (const step of [1, LOOK_WIDTH]) {
      let before = 1;
      while (before < THICK && ink[at - before * step]) before++;
      let after = 1;
      while (before + after <= THICK && ink[at + after * step]) after++;
      if (before + after <= THICK) return true;
    }
    return false;
  }

  /** The state of this dot or, because the picture trembles a little, of one next to it. */
  private near(at: number, from: number, to = from): boolean {
    const { memory } = this;
    for (let y = -LOOK_WIDTH; y <= LOOK_WIDTH; y += LOOK_WIDTH)
      for (let x = -1; x <= 1; x++) {
        const state = memory[at + y + x];
        if (state >= from && state <= to) return true;
      }
    return false;
  }

  private findBusy(): void {
    const { busy, restless } = this;
    busy.fill(0);
    for (let row = 0, block = 0; row < ROWS; row++)
      for (let column = 0; column < COLUMNS; column++, block++) {
        if (restless[block] < RESTLESS && !this.isCovered(block)) continue;
        for (let y = Math.max(0, row - 1); y <= Math.min(ROWS - 1, row + 1); y++)
          for (let x = Math.max(0, column - 1); x <= Math.min(COLUMNS - 1, column + 1); x++) busy[y * COLUMNS + x] = 1;
      }
  }

  private compare(): number {
    const { ink, memory, restless, busy } = this;
    const lines: number[] = [];
    let gone = 0;
    for (let block = 0; block < BLOCKS; block++) {
      if (this.isCovered(block)) continue;
      const row = Math.floor(block / COLUMNS);
      const column = block % COLUMNS;
      if (row === 0 || column === 0 || row === ROWS - 1 || column === COLUMNS - 1) continue;
      let lost = 0;
      let away = 0;
      for (let y = row * BLOCK; y < (row + 1) * BLOCK; y++) {
        for (let at = y * LOOK_WIDTH + column * BLOCK, end = at + BLOCK; at < end; at++) {
          if (ink[at]) {
            if (this.isLine(at)) lines.push(at);
            continue;
          }
          const state = memory[at];
          if (state >= NEW_LINE && state <= LINE) lost += 1;
          if (state === LINE) away += 1;
          memory[at] = state === LINE ? FADING : EMPTY;
        }
      }
      if (!busy[block]) gone += away;
      restless[block] = Math.min(12, restless[block] * 0.6 + lost * 0.4);
    }
    this.findBusy();

    const written: number[] = [];
    const next: number[] = [];
    let added = 0;
    for (const at of lines) {
      const calm = !busy[Math.floor(at / LOOK_WIDTH / BLOCK) * COLUMNS + Math.floor((at % LOOK_WIDTH) / BLOCK)];
      if (this.near(at, NEW_LINE)) {
        // Next to the teacher it waits until he has gone on
        if (calm) written.push(at);
        next.push(calm ? LINE : NEW_LINE);
      } else if (this.near(at, SEEN_LINE, FADING)) next.push(LINE);
      else if (memory[at] === EMPTY) {
        if (calm) added += 1;
        next.push(NEW_LINE);
      } else next.push(SEEN_LINE);
    }
    // As many old lines went away: they only moved. A new page, or a name that wanders over the picture
    const moved = gone > added * 0.6;
    lines.forEach((at, i) => (memory[at] = moved && next[i] === NEW_LINE ? SEEN_LINE : next[i]));
    // Each new dot counts only once, also when the line has moved a little since
    for (const at of written)
      for (let y = -LOOK_WIDTH; y <= LOOK_WIDTH; y += LOOK_WIDTH)
        for (let x = -1; x <= 1; x++) if (memory[at + y + x] === NEW_LINE) memory[at + y + x] = LINE;
    return written.length;
  }
}

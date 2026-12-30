import { beforeAll, describe, expect, it } from 'vitest';
import { DrawStore } from '../draw/DrawStore';
import { hasMoment, pillOf } from '../draw/timePill';
import { getActionBounds, ImageAction, PaintAction } from '../lib/pauseCanvas';
import {
  createBlankWhiteboardPage,
  MAX_WHITEBOARD_PAGES,
  WHITEBOARD_LOGICAL_H as PAGE_H,
  WHITEBOARD_LOGICAL_W as PAGE_W,
} from '../lib/whiteboardExport';
import { firstPlace, openDraft, textRoom, textWidth } from '../notebook/pages';
import { lastUsedPage, Picture, placePicture } from '../notebook/pictures';
import { findBoard, Part, WHOLE_PICTURE } from '../player/cut/findBoard';
import { LOOK_H, LOOK_W } from '../player/cut/frame';
import { boxBetween, GRIPS, moveBox, sizeBox } from '../player/cut/box';
import { stillBlocks } from '../player/cut/still';
import { stubCanvas } from './fixtures/canvas';

type Colour = [number, number, number];
const GREEN: Colour = [30, 74, 56];
const CHALK: Colour = [235, 235, 225];

/** A small picture of a lecture, drawn dot by dot. */
class Lecture {
  readonly dots = new Uint8ClampedArray(LOOK_W * LOOK_H * 4);
  /** Everything written, to check that nothing of it gets lost. */
  written = { left: LOOK_W, top: LOOK_H, right: 0, bottom: 0 };
  private seed = 7;

  constructor(board: Colour = GREEN) {
    this.box(0, 0, LOOK_W, LOOK_H, board);
  }
  private random(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  box(x: number, y: number, w: number, h: number, colour: Colour): this {
    for (let row = Math.max(0, y); row < Math.min(LOOK_H, y + h); row++)
      for (let col = Math.max(0, x); col < Math.min(LOOK_W, x + w); col++) {
        const noise = this.random() * 6 - 3;
        for (let c = 0; c < 3; c++) this.dots[(row * LOOK_W + col) * 4 + c] = colour[c] + noise;
        this.dots[(row * LOOK_W + col) * 4 + 3] = 255;
      }
    return this;
  }
  write(x: number, y: number, letters: number, colour: Colour = CHALK): this {
    for (let i = 0; i < letters; i++) {
      const left = x + i * 9;
      this.box(left, y, 1, 11, colour).box(left, y + ((i * 5) % 9), 6, 1, colour);
      if (i % 2) this.box(left + 5, y + 2, 1, 9, colour);
    }
    const { left, top, right, bottom } = this.written;
    this.written = { left: Math.min(left, x), top: Math.min(top, y), right: Math.max(right, x + letters * 9 - 3), bottom: Math.max(bottom, y + 11) };
    return this;
  }
  /** Head and shoulders, cut off by the lower edge. */
  teacher(x: number, top: number): this {
    for (let row = top; row < LOOK_H; row++) {
      const head = row < top + 44;
      const half = head ? 17 * Math.sqrt(1 - ((row - top - 22) / 22) ** 2) : Math.min(44, 14 + (row - top - 44) * 1.6);
      this.box(Math.round(x - half), row, Math.round(half * 2), 1, head ? (row < top + 14 ? [30, 24, 20] : [190, 140, 110]) : [40, 60, 130]);
    }
    return this;
  }
  grey(): Uint8Array {
    return new Uint8Array(LOOK_W * LOOK_H).map((_, i) => (this.dots[i * 4] + this.dots[i * 4 + 1] * 2 + this.dots[i * 4 + 2]) >> 2);
  }
}

const shows = (part: Part, { left, top, right, bottom }: Lecture['written']) =>
  part.x * LOOK_W <= left && part.y * LOOK_H <= top && (part.x + part.w) * LOOK_W >= right && (part.y + part.h) * LOOK_H >= bottom;

describe('finding the board', () => {
  it('cuts out the writing and leaves the teacher away', () => {
    const lecture = new Lecture().write(40, 30, 20).write(40, 60, 12).write(40, 90, 16).teacher(390, 110);
    const part = findBoard(lecture.dots);
    expect(shows(part, lecture.written)).toBe(true);
    expect((part.x + part.w) * LOOK_W).toBeLessThan(345);
    expect((part.y + part.h) * LOOK_H).toBeLessThan(150);
  });

  it('works on a white board and when the teacher stands on the left', () => {
    const lecture = new Lecture([244, 245, 246]).write(200, 40, 24, [20, 40, 160]).write(200, 80, 10, [200, 30, 30]).teacher(80, 100);
    const part = findBoard(lecture.dots);
    expect(shows(part, lecture.written)).toBe(true);
    expect(part.x * LOOK_W).toBeGreaterThan(130);
  });

  it('leaves a person in one colour away, who is nearly as wide as a box', () => {
    const lecture = new Lecture().write(12, 12, 14).write(12, 30, 12);
    for (let row = 192; row < LOOK_H; row++) {
      const cut = row < 218 ? Math.round(26 - Math.sqrt(26 ** 2 - (218 - row) ** 2)) : 0;
      lecture.box(400 + cut, row, 64 - 2 * cut, 1, [40, 40, 160]);
    }
    const part = findBoard(lecture.dots);
    expect(shows(part, lecture.written)).toBe(true);
    expect(part.w).toBeLessThan(0.5);
  });

  it('never cuts anything off that is written, wherever it is', () => {
    let seed = 11;
    const random = (to: number) => {
      seed = (seed * 16807) % 2147483647;
      return Math.floor((seed / 2147483647) * to);
    };
    for (let round = 0; round < 60; round++) {
      const lecture = new Lecture(round % 2 ? GREEN : [22, 22, 24]);
      for (let line = 0; line <= random(5); line++) {
        const letters = 3 + random(20);
        lecture.write(6 + random(LOOK_W - 20 - letters * 9), 6 + random(LOOK_H - 24), letters);
      }
      expect(shows(findBoard(lecture.dots), lecture.written), `round ${round}`).toBe(true);
    }
  });

  it('keeps the writing on both sides of the teacher', () => {
    const lecture = new Lecture().write(20, 40, 12).write(360, 40, 11).teacher(240, 100);
    expect(shows(findBoard(lecture.dots), lecture.written)).toBe(true);
  });

  it('takes away black bars, a wall and the floor', () => {
    const bars = new Lecture([0, 0, 0]).box(60, 0, 360, LOOK_H, GREEN);
    expect(findBoard(bars.dots)).toEqual({ x: 60 / LOOK_W, y: 0, w: 360 / LOOK_W, h: 1 });
    const room = new Lecture([200, 190, 170]).box(70, 20, 340, 200, [110, 70, 40]).box(76, 26, 328, 188, GREEN);
    room.write(100, 44, 14).write(100, 74, 8).teacher(380, 90);
    const part = findBoard(room.dots);
    expect(shows(part, room.written)).toBe(true);
    expect(part.w).toBeLessThan(0.5);
  });

  it('keeps a coloured box with the answer at the lower edge', () => {
    const lecture = new Lecture([250, 250, 250])
      .write(30, 40, 30, [20, 20, 30])
      .box(0, 190, 220, 80, [255, 226, 120])
      .write(20, 205, 18, [30, 20, 0]);
    lecture.write(20, 235, 14, [30, 20, 0]);
    expect(shows(findBoard(lecture.dots), lecture.written)).toBe(true);
  });

  it('shows everything when there is no board or nothing on it', () => {
    expect(findBoard(new Lecture().teacher(380, 100).dots)).toEqual(WHOLE_PICTURE);
    const street = new Lecture();
    for (let i = 0; i < 700; i++)
      street.box((i * 97) % LOOK_W, (i * 61) % LOOK_H, 12 + (i % 40), 12 + (i % 31), [(i * 53) % 256, (i * 91) % 256, (i * 29) % 256]);
    expect(findBoard(street.dots)).toEqual(WHOLE_PICTURE);
  });

  it('knows a title bar and a logo, because they stay the same during the whole lecture', () => {
    const withBar = (lecture: Lecture) =>
      lecture.box(20, 4, 420, 22, [70, 80, 60]).write(30, 10, 10).write(330, 10, 11).box(444, 2, 26, 26, [200, 40, 40]);
    const looks = [
      withBar(new Lecture()),
      withBar(new Lecture().write(40, 50, 9).teacher(380, 100)),
      withBar(new Lecture().write(60, 150, 30).teacher(360, 100)),
      // The end shows something else
      new Lecture([240, 240, 240]),
    ].map((lecture) => lecture.grey());
    const now = withBar(new Lecture().write(40, 60, 18).write(40, 90, 12).write(40, 120, 15).teacher(385, 105));
    const still = stillBlocks(now.grey(), looks);
    const part = findBoard(now.dots, still);
    expect(shows(part, { left: 40, top: 60, right: 200, bottom: 131 })).toBe(true);
    expect(part.y * LOOK_H).toBeGreaterThan(26);
    expect(part.w).toBeLessThan(0.6);
    // Without these looks, the bar could be a heading, so it stays
    expect(findBoard(now.dots).y * LOOK_H).toBeLessThan(10);
  });
});

const picture: Picture = { dataUrl: 'data:image/jpeg;base64,AAAA', width: 1400, height: 780, share: 1 };
const at = (time: number) => ({ videoId: 'a', time });
let lectures = 0;
const notebook = () => openDraft(`cut-${++lectures}`).store;
const images = (store: DrawStore, index = 0) => store.get().pages[index].actions.filter((a): a is ImageAction => a.kind === 'image');
const text = (x: number, y: number, words: string): PaintAction => ({
  id: `t${x}-${y}`,
  kind: 'text',
  color: '#000',
  size: 1,
  x,
  y,
  text: words,
  fontSize: 28,
  bold: true,
  italic: false,
  underline: false,
  strikethrough: false,
  align: 'left',
  bgFill: false,
});

describe('pictures from the video in the notebook', () => {
  beforeAll(stubCanvas);

  it('puts two large ones on a page, on the right, and the third one on a new page', () => {
    const store = notebook();
    const placed = [10, 20, 30].map((time) => placePicture(store, picture, at(time))!);
    expect(placed.map((p) => p.index)).toEqual([0, 0, 1]);
    expect(store.get().pages).toHaveLength(2);
    const [first, second] = images(store);
    expect(first.moment).toEqual({ videoId: 'a', time: 10 });
    for (const image of [first, second]) {
      expect(image.x).toBeGreaterThanOrEqual(PAGE_W / 2);
      expect(image.x + image.w).toBeLessThanOrEqual(PAGE_W);
      expect(image.w / image.h).toBeCloseTo(1400 / 780, 1);
      const pill = pillOf({ ...image, moment: image.moment! });
      expect(pill.y + pill.h).toBeLessThan(PAGE_H);
    }
    const pill = pillOf({ ...first, moment: first.moment! });
    expect(pill.label).toBe('0:10');
    expect(second.y).toBeGreaterThan(pill.y + pill.h);
    store.undo();
    expect(store.get().pages).toHaveLength(1);
  });

  it('never covers what the student wrote or drew', () => {
    const store = notebook();
    const id = store.get().pages[0].id;
    store.add(id, [text(98, 100, 'my notes'), text(800, 90, 'a note on the right')]);
    const placed = placePicture(store, { ...picture, height: 500 }, at(5))!;
    const [image] = images(store);
    expect(placed.index).toBe(0);
    expect(image.y).toBeGreaterThan(130);
    const note = getActionBounds(store.get().pages[0].actions[1]);
    expect(note.y + note.h).toBeLessThan(image.y);
  });

  it('goes on from the page where the student is', () => {
    const store = notebook();
    store.commit([...store.get().pages, createBlankWhiteboardPage(), createBlankWhiteboardPage()]);
    expect(placePicture(store, picture, at(1), 1)!.index).toBe(1);
    expect(lastUsedPage(store.get().pages)).toBe(1);
    expect(placePicture(store, picture, at(2), 1)!.index).toBe(1);
    expect(placePicture(store, picture, at(3), 1)!.index).toBe(2);
  });

  it('stops when the notebook is full', () => {
    const store = notebook();
    const wide = text(98, 40, 'x'.repeat(200));
    const full = Array.from({ length: MAX_WHITEBOARD_PAGES }, () => ({
      ...createBlankWhiteboardPage(),
      actions: Array.from({ length: 22 }, (_, row) => ({ ...wide, id: `w${row}`, y: 40 + row * 40 }) as PaintAction),
    }));
    store.commit(full);
    expect(placePicture(store, picture, at(1))).toBeNull();
    expect(store.get().pages).toHaveLength(MAX_WHITEBOARD_PAGES);
  });

  it('is a picture like any other: selected at once, moved, made larger, and taken back with undo', () => {
    const store = notebook();
    store.startTyping({ pageId: store.get().pages[0].id, x: 98, y: 100, maxWidth: 400, value: 'half a word' });
    const placed = placePicture(store, picture, at(60.2))!;
    // What was typed stays
    expect(store.get().pages[0].actions.map((a) => a.kind)).toEqual(['text', 'image']);
    expect(store.get()).toMatchObject({ tool: 'none', typing: null, pageId: placed.pageId, selected: [placed.id] });
    const [before] = images(store);
    store.nudge(-300, 40);
    expect(images(store)[0]).toMatchObject({ x: before.x - 300, y: before.y + 40, moment: at(60.2) });
    store.duplicateChosen();
    expect(images(store).every(hasMoment)).toBe(true);
    store.removeChosen();
    store.undo();
    store.undo();
    store.undo();
    expect(images(store)).toEqual([before]);
    // Pictures from elsewhere have no time
    expect(hasMoment({ ...before, moment: undefined })).toBe(false);
  });

  it('is as large on paper as it was in the video, and always fits on the right half', () => {
    const widthOf = (cut: Partial<Picture>) => {
      const store = notebook();
      placePicture(store, { ...picture, ...cut }, at(1));
      return images(store)[0].w;
    };
    const small = widthOf({ width: 300, height: 90, share: 0.15 });
    const twice = widthOf({ width: 600, height: 90, share: 0.3 });
    expect(twice / small).toBeCloseTo(2, 1);
    expect(widthOf({ width: 40, height: 30, share: 0.02 })).toBe(150);
    expect(widthOf({ share: 1 })).toBeLessThanOrEqual(PAGE_W / 2);
    expect(widthOf({ width: 300, height: 1000, share: 0.2 })).toBeLessThan(150);
  });

  it('lets text end in front of a picture', () => {
    const store = notebook();
    const page = () => store.get().pages[0];
    const start = firstPlace(page(), store.get().text);
    expect(textRoom(page(), start)).toBe(textWidth(start.x));
    placePicture(store, picture, at(1));
    const [board] = images(store);
    expect(start.x + textRoom(page(), start)).toBeLessThan(board.x);
    // Far below it, and right of its left edge, everything is as before
    expect(textRoom(page(), { x: start.x, y: board.y + board.h + 5 })).toBe(textWidth(start.x));
    expect(textRoom(page(), { x: board.x + 20, y: board.y + 40 })).toBe(textWidth(board.x + 20));
  });
});

describe('the box over the video', () => {
  const box = { x: 0.2, y: 0.3, w: 0.4, h: 0.2 };
  const close = (a: Part, b: Part) => (Object.keys(b) as (keyof Part)[]).forEach((key) => expect(a[key], key).toBeCloseTo(b[key], 6));

  it('can be pulled in every direction, and ends at the edges of the picture', () => {
    close(boxBetween({ x: 0.6, y: 0.5 }, { x: 0.2, y: 0.3 }), box);
    close(boxBetween({ x: 0.5, y: 0.5 }, { x: 1.4, y: -0.2 }), { x: 0.5, y: 0, w: 0.5, h: 0.5 });
  });

  it('moves as a whole and keeps its size', () => {
    close(moveBox(box, 0.1, -0.1), { ...box, x: 0.3, y: 0.2 });
    close(moveBox(box, 5, 5), { ...box, x: 0.6, y: 0.8 });
    close(moveBox(box, -5, -5), { ...box, x: 0, y: 0 });
  });

  it('changes at each handle only the sides that belong to it', () => {
    for (const grip of GRIPS) {
      const next = sizeBox(box, grip, 0.05, 0.05);
      expect(next.x, grip).toBeCloseTo(grip.includes('w') ? 0.25 : 0.2, 6);
      expect(next.y, grip).toBeCloseTo(grip.startsWith('n') ? 0.35 : 0.3, 6);
      expect(next.x + next.w, grip).toBeCloseTo(grip.includes('e') ? 0.65 : 0.6, 6);
      expect(next.y + next.h, grip).toBeCloseTo(grip.startsWith('s') ? 0.55 : 0.5, 6);
    }
    // Over the other side it turns around
    close(sizeBox(box, 'e', -0.5, 0), { x: 0.1, y: 0.3, w: 0.1, h: 0.2 });
  });
});

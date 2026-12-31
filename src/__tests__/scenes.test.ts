import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BoardReader, LOOK_HEIGHT, LOOK_WIDTH } from '../player/adaptive/board';
import { FaceFinder } from '../player/adaptive/faces';
import { addScenes, firstUnseen, mixScenes, type Scene, sceneAt, SceneReader, type SceneSpan, speedDuring } from '../player/adaptive/scenes';
import { SmallPicture } from './fixtures/smallPicture';

const DARK = [36, 210] as const;
const WHITE = [225, 60] as const;
const file = readFileSync(join(__dirname, '../player/adaptive/faces.bin'));
const finder = () => new FaceFinder(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);

/** Dots of new writing after each picture. */
const read = (pictures: SmallPicture[]) => {
  const board = new BoardReader();
  return pictures.map((picture) => board.look(picture.dots));
};

describe('reading the board', () => {
  for (const [name, [board, ink]] of [
    ['dark', DARK],
    ['white', WHITE],
  ] as const) {
    it(`sees new writing on a ${name} board, once`, () => {
      const pictures = [0, 0, 6, 12, 18, 18, 18, 18].map((letters, i) => new SmallPicture(board, ink, i + 1).letters(letters));
      const written = read(pictures);
      expect(written.slice(0, 3)).toEqual([0, 0, 0]);
      // Writing counts when it is still there at the next look
      for (const dots of written.slice(3, 6)) expect(dots).toBeGreaterThan(100);
      expect(Math.max(...written.slice(6))).toBeLessThan(5);
    });
  }

  it('a teacher who walks in front of old writing writes nothing', () => {
    const pictures = Array.from({ length: 14 }, (_, i) =>
      new SmallPicture(...DARK, i + 1).letters(60).teacher(120 + ((i * 37) % 260), 150, i % 3 > 0)
    );
    expect(Math.max(...read(pictures))).toBeLessThan(25);
  });

  it('sees what was written behind the teacher as soon as he has gone on', () => {
    const at = (i: number, letters: number, x: number) => new SmallPicture(...DARK, i + 1).letters(letters).teacher(x, 80, false);
    const written = read([at(0, 0, 400), at(1, 0, 400), at(2, 6, 60), at(3, 10, 60), at(4, 10, 400), at(5, 10, 400), at(6, 10, 400), at(7, 10, 400)]);
    expect(written.reduce((a, b) => a + b, 0)).toBeGreaterThan(200);
  });

  it('a new page with other text is not writing', () => {
    const pictures = [0, 0, 0, 100, 100, 100, 200, 200, 200].map((from, i) => new SmallPicture(...WHITE, i + 1).letters(80, from % 170));
    expect(Math.max(...read(pictures))).toBeLessThan(25);
  });
});

describe('finding faces', () => {
  const pictures = (front: boolean, move: number) =>
    [0, 1, 2, 3].map((i) => new SmallPicture(...DARK, i + 1).letters(20).teacher(330 + i * move, 120, front).dots);

  it('knows when somebody looks to the front', () => {
    const faces = finder();
    expect(pictures(true, 5).map((picture) => faces.looksAtUs(picture))).toEqual([true, true, true, true]);
    expect(pictures(false, 5).map((picture) => faces.looksAtUs(picture))).toEqual([false, false, false, false]);
  });

  it('a photo on a slide is not a teacher', () => {
    const faces = finder();
    expect(
      pictures(true, 0)
        .map((picture) => faces.looksAtUs(picture))
        .slice(1)
    ).toEqual([false, false, false]);
  });
});

describe('what the teacher does', () => {
  /** One look every 3 seconds. A letter of the text is one look: w = writes, f = face, W = both, . = nothing. */
  const scenes = (looks: string) => {
    let letters = 0;
    const reader = new SceneReader(() => 'fW'.includes(looks[at]));
    let at = 0;
    let all: SceneSpan[] = [];
    for (; at < looks.length; at++) {
      if ('wW'.includes(looks[at])) letters += 6;
      all = addScenes(all, reader.add(at * 3, new SmallPicture(...DARK, at + 1).letters(letters).dots));
    }
    at -= 1;
    return addScenes(all, reader.finish());
  };
  const during = (list: SceneSpan[], from: number, to: number) => {
    const seen = new Set<Scene | null>();
    for (let t = from; t < to; t += 0.5) seen.add(sceneAt(list, t));
    return [...seen];
  };

  it('writes, then looks at the class', () => {
    const list = scenes('ffff' + 'wwwww' + 'fffff');
    expect(during(list, 0, 9)).toEqual(['facing']);
    expect(during(list, 9.5, 24)).toEqual(['writing']);
    expect(during(list, 26, 38)).toEqual(['facing']);
  });

  it('lifting the pen for a moment is still writing, turning away without writing is neither', () => {
    expect(during(scenes('ffwww.www.f'), 4, 24)).toEqual(['writing']);
    expect(during(scenes('fff......f'), 8, 24)).toEqual(['other']);
  });

  it('turning to the class after writing is no writing, although his arm uncovers the last words', () => {
    // W: he looks at us, and something new can be seen
    const list = scenes('fff' + 'wwww' + 'WWff' + 'ff');
    expect(during(list, 10, 19)).toEqual(['writing']);
    expect(during(list, 21.5, 36)).toEqual(['facing']);
  });

  it('a teacher who always looks at us while he writes on a tablet is writing', () => {
    const list = scenes('ffff' + 'WWWWWW' + 'ffff');
    expect(during(list, 10, 26)).toEqual(['writing']);
    expect(during(list, 28, 38)).toEqual(['facing']);
  });

  it('stays at the board for a moment before and after writing, but not for long', () => {
    const list = scenes('fff' + '.www' + '.........' + 'ff');
    expect(during(list, 9.5, 24)).toEqual(['writing']);
    expect(during(list, 30, 42)).toEqual(['other']);
  });

  it('sees writing also when no teacher is in the picture', () => {
    const list = scenes('...' + 'wwww' + '......');
    expect(during(list, 7, 18)).toEqual(['writing']);
    expect(during(list, 22, 36)).toEqual(['other']);
  });

  it('new parts replace old ones, and the next unknown moment is found', () => {
    const known = addScenes([{ start: 0, end: 30, scene: 'facing' }], [{ start: 10, end: 20, scene: 'writing' }]);
    expect(known).toEqual([
      { start: 0, end: 10, scene: 'facing' },
      { start: 10, end: 20, scene: 'writing' },
      { start: 20, end: 30, scene: 'facing' },
    ]);
    expect(firstUnseen(known, 5)).toBe(30);
    expect(firstUnseen(known, 40)).toBe(40);
    expect(sceneAt(known, 15)).toBe('writing');
    expect(sceneAt(known, 31)).toBeNull();
  });
});

describe('speed while the teacher writes or looks at the class', () => {
  it('is a little slower and faster than for the same talk without the picture', () => {
    for (const rate of [1, 1.2, 1.4, 1.6]) {
      expect(speedDuring('writing', rate)).toBeLessThanOrEqual(rate);
      expect(speedDuring('writing', rate)).toBeGreaterThanOrEqual(1);
      expect(speedDuring('facing', rate)).toBeGreaterThan(rate);
      expect(speedDuring('facing', rate)).toBeLessThanOrEqual(1.75);
      expect(speedDuring('facing', rate) - speedDuring('writing', rate)).toBeGreaterThanOrEqual(0.25);
      expect(speedDuring('other', rate)).toBe(rate);
    }
    // Nobody talks: quick, but not while the student has to copy
    expect(speedDuring('facing', 1.8)).toBe(1.8);
    expect(speedDuring('writing', 1.8)).toBe(1.15);
  });

  it('is mixed into the plan of the sound at the right moments', () => {
    const spans = [
      { start: 0, end: 20, rate: 1.3 },
      { start: 20, end: 25, rate: 1.8 },
      { start: 25, end: 60, rate: 1.3 },
    ];
    const plan = mixScenes(spans, [
      { start: 5, end: 22, scene: 'writing' },
      { start: 22, end: 40, scene: 'facing' },
    ]);
    const at = (time: number) => plan.find((span) => time >= span.start && time < span.end)?.rate;
    expect([2, 10, 21, 23, 30, 50].map(at)).toEqual([1.3, 1.09, 1.15, 1.8, 1.49, 1.3]);
    expect(plan[0].start).toBe(0);
    expect(plan[plan.length - 1].end).toBe(60);
    plan.slice(1).forEach((span, i) => expect(span.start).toBeCloseTo(plan[i].end, 5));
    expect(mixScenes(spans, [])).toBe(spans);
  });
});

it('the small picture has room for whole blocks', () => {
  expect([LOOK_WIDTH % 10, LOOK_HEIGHT % 10]).toEqual([0, 0]);
});

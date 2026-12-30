import { describe, expect, it } from 'vitest';
import { ERAS, RANKS } from '../game/ranks';
import { landsOf, partOfRoad, pathOf, pointOn, shapeOf, standOn } from '../game/way';

const WIDTHS = [260, 292, 330, 362, 430, 619, 620, 766, 900, 1354, 1900, 2600];
const PLACES = [-1, 0, 1, 2];

describe('the seven lands', () => {
  it('give every rank a place of its own, three in every land', () => {
    const lands = landsOf(700, 700, []);
    expect(lands.length).toBe(ERAS.length);
    expect(lands.map(({ stops }) => stops.length)).toEqual([3, 3, 3, 3, 3, 3, 3]);
    expect(lands.flatMap(({ stops }) => stops.map(({ rank }) => rank.id))).toEqual(RANKS.map(({ id }) => id));
    for (const { saying } of RANKS) expect(saying.length).toBeLessThan(46);
  });

  it('know what is reached, since when, and how far the rest is', () => {
    const history: [string, number][] = [
      ['2026-12-01', 760],
      ['2026-12-02', 830],
      ['2026-12-05', 1120],
      ['2026-12-09', 1090],
    ];
    const stops = landsOf(1090, 1120, history).flatMap((land) => land.stops);
    expect(stops.slice(0, 5).map(({ isReached, isNow, day, left }) => [isReached, isNow, day, left])).toEqual([
      [true, false, '2026-12-01', 0],
      [true, false, '2026-12-02', 0],
      [true, true, '2026-12-05', 0],
      // The best rating counts: what was reached once keeps its colours, also after some days without study
      [true, false, '2026-12-05', 10],
      [false, false, undefined, 160],
    ]);
    expect(stops.filter(({ isNow }) => isNow).length).toBe(1);
  });

  it('put the student on the right part of the road', () => {
    expect(partOfRoad(0)).toBe(0);
    expect(partOfRoad(700)).toBe(0);
    expect(partOfRoad(750)).toBe(0.5);
    expect(partOfRoad(800)).toBe(0);
    expect(partOfRoad(875)).toBe(0.5);
    // From ANANTA to Chakravarti it is one long road, although stars come in between
    expect(partOfRoad(7000)).toBe(0.5);
    // Behind GOD the road goes from star to star
    expect(partOfRoad(10_250)).toBe(0.5);
    expect(partOfRoad(10_500)).toBe(0);
  });
});

describe('the shape of a land', () => {
  it('has every rank on its own line, from side to side, on every screen', () => {
    for (const width of WIDTHS)
      for (const now of PLACES) {
        const { places, size, height, horizon, grounds } = shapeOf(width, now);
        expect(places.map(({ isLeft }) => isLeft)).toEqual([false, true, false]);
        for (const [i, { x, y }] of places.entries()) {
          expect(x - size / 2).toBeGreaterThan(0);
          expect(x + size / 2).toBeLessThan(width);
          expect(y - size / 2).toBeGreaterThan(horizon - 6);
          expect(y + size / 2).toBeLessThan(height);
          expect(y).toBeGreaterThan(grounds[i]);
          if (i > 0) expect(y - places[i - 1].y).toBeGreaterThan(size);
        }
      }
  });

  it('has one road without a gap, from the gate out of the land', () => {
    for (const width of WIDTHS) {
      const { roads, gate, places, height } = shapeOf(width, 1);
      expect(roads[0].from).toEqual(gate);
      for (let i = 1; i < roads.length; i++) expect(roads[i].from).toEqual(roads[i - 1].to);
      expect(roads[2].to).toBe(places[2]);
      expect(roads[3].to.y).toBeGreaterThan(height);
      for (const road of roads) {
        expect(pathOf(road)).toMatch(/^M[\d.]+ [\d.]+C([\d.-]+ ){5}[\d.]+$/);
        expect(pointOn(road, 0)).toMatchObject({ x: road.from.x, y: road.from.y });
        expect(pointOn(road, 1).x).toBeCloseTo(road.to.x);
        expect(pointOn(road, 1).y).toBeCloseTo(road.to.y);
        // Same steps, same distance
        const steps = Array.from({ length: 21 }, (_, i) => pointOn(road, i / 20));
        const far = steps.slice(1).map((point, i) => Math.hypot(point.x - steps[i].x, point.y - steps[i].y));
        expect(Math.max(...far) - Math.min(...far)).toBeLessThan(Math.max(...far) * 0.12);
      }
    }
  });

  it('keeps Taara off the badges, and moves her on with every point', () => {
    for (const width of WIDTHS)
      for (const now of [0, 1, 2]) {
        const shape = shapeOf(width, now);
        let last = -1;
        for (const part of [0, 0.25, 0.5, 0.75, 1]) {
          const at = standOn(shape, now + 1, part);
          expect(at).toBeGreaterThan(last);
          expect(at).toBeLessThan(1);
          last = at;
          const { x, y } = pointOn(shape.roads[now + 1], at);
          for (const place of shape.places) expect(Math.hypot(place.x - x, place.y - y)).toBeGreaterThan(shape.size / 2 + 8);
          expect(y).toBeLessThan(shape.height);
        }
      }
  });

  it('keeps the picture of Krishna free: at the top, the student sits below it', () => {
    for (const width of WIDTHS)
      for (const part of [0, 0.5, 1]) {
        const shape = shapeOf(width, 2, true);
        const feet = pointOn(shape.roads[3], standOn(shape, 3, part));
        expect(feet.y - shape.tall).toBeGreaterThan(shape.places[2].y + shape.size / 2);
        expect(feet.y).toBeLessThan(shape.height);
      }
  });
});

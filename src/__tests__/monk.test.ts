import { describe, expect, it } from 'vitest';
import { MonkEnd, MonkMode } from '../game/MonkMode';

const MIN = 60_000;

/** Monk Mode with a clock that the test moves. */
function session() {
  let time = 1000;
  const ends: [number, MonkEnd][] = [];
  const monk = new MonkMode(
    (minutes, how) => ends.push([minutes, how]),
    () => time
  );
  return { monk, ends, pass: (ms: number) => (time += ms) };
}

describe('Monk Mode', () => {
  it('is pure after enough honest minutes, and the next session begins by itself', () => {
    const { monk, ends } = session();
    monk.start(25);
    monk.setPlaying(true);
    for (let i = 0; i < 25 * 12 - 1; i++) monk.add(5);
    expect(ends).toEqual([]);
    monk.add(8);
    expect(ends).toEqual([[25, 'pure']]);
    expect(monk.get()).toEqual({ on: true, minutes: 25, done: 3 });
  });

  it('allows a short look away and a short pause, for writing', () => {
    const { monk, ends, pass } = session();
    monk.start(25);
    monk.setPlaying(true);
    monk.add(600);
    monk.setAway(true);
    pass(9000);
    monk.setAway(false);
    monk.setPlaying(false);
    pass(4.5 * MIN);
    monk.setPlaying(true);
    expect(ends).toEqual([]);
    expect(monk.get().done).toBe(600);
  });

  it('ends when somebody leaves, makes a long pause or switches it off', () => {
    const { monk, ends, pass } = session();
    monk.start(50);
    monk.setPlaying(true);
    monk.add(600);
    monk.setAway(true);
    pass(11_000);
    monk.setAway(false);
    monk.add(300);
    monk.setPlaying(false);
    pass(6 * MIN);
    monk.setPlaying(true);
    monk.add(300);
    monk.stop();
    monk.stop();
    expect(ends).toEqual([
      [50, 'away'],
      [50, 'pause'],
      [50, 'stopped'],
    ]);
    expect(monk.get()).toMatchObject({ on: false, done: 0 });
  });

  it('does not count a session that has just begun, or anything while it is off', () => {
    const { monk, ends, pass } = session();
    monk.add(5000);
    monk.setAway(true);
    pass(60_000);
    monk.setAway(false);
    monk.start(25);
    // Choosing the lecture takes some minutes
    pass(9 * MIN);
    monk.setPlaying(true);
    monk.add(30);
    monk.stop();
    expect(ends).toEqual([]);
  });
});

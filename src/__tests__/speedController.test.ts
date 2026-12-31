import { describe, expect, it, vi } from 'vitest';
import { cleanSpeed, decideSpeed, SpeedController, SpeedTarget } from '../player/speed/SpeedController';
import { SpeedWatch } from '../player/speed/SpeedWatch';
import { snapYouTubePlaybackRate } from '../player/speed/targets';

/** A player that can be changed from outside, like a <video> element. */
function fakePlayer(rate = 1) {
  const player = {
    rate,
    writes: [] as number[],
    read: () => player.rate as number | null,
    write: (next: number) => {
      player.writes.push(next);
      player.rate = next;
    },
    fit: cleanSpeed,
  };
  return player satisfies SpeedTarget & { rate: number };
}

describe('who decides the speed', () => {
  const base = { manual: 1.5, adaptiveOn: true, adaptiveRate: 1.8, hold: true, recording: true, room: 1.4 };

  it('recording, then the friends in the room, then holding, then Smart Adaptive, then the chosen speed', () => {
    expect(decideSpeed(base)).toEqual({ mode: 'recording', rate: 1 });
    expect(decideSpeed({ ...base, recording: false })).toEqual({ mode: 'room', rate: 1.4 });
    const alone = { ...base, recording: false, room: null };
    expect(decideSpeed(alone)).toEqual({ mode: 'hold', rate: 2 });
    expect(decideSpeed({ ...alone, hold: false })).toEqual({ mode: 'adaptive', rate: 1.8 });
    expect(decideSpeed({ ...alone, hold: false, adaptiveOn: false })).toEqual({ mode: 'manual', rate: 1.5 });
  });

  it('knows the own speed of the student while he watches with others', () => {
    const speed = new SpeedController(1.5);
    const player = fakePlayer();
    speed.attach(player);
    speed.setRoom(1.03);
    expect([player.rate, speed.wanted(), speed.own()]).toEqual([1.03, 1.03, 1.5]);
    speed.setRoom(null);
    expect(player.rate).toBe(1.5);
  });

  it('Smart Adaptive without a plan leaves the chosen speed alone', () => {
    expect(decideSpeed({ ...base, recording: false, room: null, hold: false, adaptiveRate: null }).rate).toBe(1.5);
  });

  it('only accepts speeds from 0.25x to 4x', () => {
    expect([0, 0.1, 1.1, 2.25, 4, 9, NaN].map(cleanSpeed)).toEqual([0.25, 0.25, 1.1, 2.25, 4, 4, 1]);
  });
});

describe('SpeedController', () => {
  it('puts the chosen speed back when the browser resets it', () => {
    const speed = new SpeedController(1.75);
    const player = fakePlayer();
    speed.attach(player);
    expect(player.rate).toBe(1.75);
    player.rate = 1; // a new file was loaded
    speed.check();
    expect(player.rate).toBe(1.75);
  });

  it('keeps the chosen speed for the next player', () => {
    const speed = new SpeedController(1);
    const first = fakePlayer();
    speed.attach(first);
    speed.setManual(1.25);
    speed.detach(first);
    const second = fakePlayer();
    speed.attach(second);
    expect(second.rate).toBe(1.25);
  });

  it('goes back to the chosen speed after holding, also when it changed in the meantime', () => {
    const speed = new SpeedController(1.25);
    const player = fakePlayer();
    speed.attach(player);
    speed.setHold(true);
    expect(player.rate).toBe(2);
    speed.setManual(1.5);
    expect(player.rate).toBe(2);
    speed.setHold(false);
    expect(player.rate).toBe(1.5);
  });

  it('never touches the chosen speed while Smart Adaptive runs', () => {
    const speed = new SpeedController(1.5);
    const player = fakePlayer();
    speed.attach(player);
    speed.setAdaptive(true);
    speed.setAdaptiveRate(1.8);
    expect(player.rate).toBe(1.8);
    expect(speed.getSnapshot()).toMatchObject({ manual: 1.5, mode: 'adaptive' });
    speed.setAdaptive(false);
    expect(player.rate).toBe(1.5);
  });

  it('writes to the player only when the speed really changes', () => {
    const speed = new SpeedController(1.5);
    const player = fakePlayer();
    speed.attach(player);
    for (let i = 0; i < 20; i++) {
      speed.setManual(1.5);
      speed.check();
    }
    expect(player.writes).toEqual([1.5]);
  });

  it('tells its listeners once for one change', () => {
    const speed = new SpeedController(1);
    const listener = vi.fn();
    const stop = speed.subscribe(listener);
    speed.setManual(2);
    speed.setManual(2);
    stop();
    speed.setManual(3);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('gives up and says so when something else fights for the speed', () => {
    let now = 0;
    const speed = new SpeedController(1.5, () => now);
    const player = fakePlayer();
    speed.attach(player);
    for (let i = 0; i < 30; i++) {
      now += 50;
      player.rate = 3;
      speed.check();
    }
    expect(speed.getSnapshot().heldAt).toBe(3);
    expect(player.rate).toBe(3);
    speed.setManual(1.25); // the student tries again
    expect(player.rate).toBe(1.25);
  });

  it('first tries again when the measured speed is wrong, then tells the student', () => {
    const speed = new SpeedController(2);
    const force = vi.fn();
    speed.attach({ ...fakePlayer(), force });
    speed.measured(1);
    expect(force).toHaveBeenCalledWith(2);
    expect(speed.getSnapshot().heldAt).toBeNull();
    speed.measured(1);
    expect(speed.getSnapshot().heldAt).toBe(1);
    speed.measured(null);
    expect(speed.getSnapshot().heldAt).toBeNull();
  });
});

describe('SpeedWatch', () => {
  /** Plays for `seconds`, with 4 samples per second. `real` is what the video does, `wanted` what it should do. */
  function play(seconds: number, real: (t: number) => number, wanted: (t: number) => number, hasToSettle = false) {
    const results: (number | null)[] = [];
    const watch = new SpeedWatch((result) => results.push(result), hasToSettle);
    let video = 0;
    for (let t = 0; t <= seconds; t += 0.25) {
      watch.sample(video, t * 1000, wanted(t));
      video += real(t) * 0.25;
    }
    return { results, watch, video };
  }

  it('does not blame anybody when Safari stands still for a moment at a change of the speed', () => {
    const wanted = (t: number) => (t < 3 ? 1 : t < 7 ? 1.8 : 1.2);
    const real = (t: number) => ((t >= 3 && t < 4) || (t >= 7 && t < 8) ? 0 : wanted(t));
    expect(play(30, real, wanted).results.some((result) => result !== null)).toBe(true);
    expect(play(30, real, wanted, true).results.filter((result) => result !== null)).toEqual([]);
    // A video that is really held is still found
    expect(play(30, () => 1, wanted, true).results).toContain(1);
  });

  it('finds the real speed within a few seconds', () => {
    expect(
      play(
        2.5,
        () => 1,
        () => 4
      ).results
    ).toEqual([1]);
    expect(
      play(
        5,
        () => 1,
        () => 1.25
      ).results
    ).toEqual([1]);
    expect(
      play(
        2.5,
        () => 3,
        () => 1
      ).results
    ).toEqual([3]);
  });

  it('is content when the video runs as it should, also while the speed changes all the time', () => {
    expect(
      play(
        17,
        () => 2,
        () => 2
      ).results
    ).toEqual([null, null]);
    const wave = (t: number) => 1.4 + 0.4 * Math.sin(t);
    expect(play(17, wave, wave).results).toEqual([null, null]);
    // The browser needs a moment for the first second
    expect(
      play(
        9,
        (t) => (t < 0.3 ? 0 : 1),
        () => 1
      ).results
    ).toEqual([null]);
  });

  it('starts again after a jump, a pause or a sleeping laptop', () => {
    const { watch, results } = play(
      1.5,
      () => 1,
      () => 1
    );
    watch.sample(400, 1_800, 1);
    watch.restart();
    watch.sample(400, 2_000, 1);
    watch.sample(400.25, 60_000, 1);
    watch.sample(20, 60_250, 1);
    for (let t = 0.25; t <= 2.5; t += 0.25) watch.sample(20 + t, 60_250 + t * 1000, 1);
    expect(results).toEqual([]);
  });
});

describe('snapYouTubePlaybackRate', () => {
  it('takes the nearest speed that YouTube has and ignores its early answer [1]', () => {
    expect(snapYouTubePlaybackRate(1.4)).toBe(1.5);
    expect(snapYouTubePlaybackRate(1.1)).toBe(1);
    expect(snapYouTubePlaybackRate(4)).toBe(2);
    expect(snapYouTubePlaybackRate(0.1)).toBe(0.25);
    expect(snapYouTubePlaybackRate(1.3, [0.5, 1, 1.5, 2])).toBe(1.5);
    expect(snapYouTubePlaybackRate(2, [1])).toBe(2);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { cleanSpeed, decideSpeed, SpeedController, SpeedTarget } from '../player/speed/SpeedController';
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
  const base = { manual: 1.5, adaptiveOn: true, adaptiveRate: 1.8, hold: true, recording: true };

  it('recording, then holding, then Smart Adaptive, then the chosen speed', () => {
    expect(decideSpeed(base)).toEqual({ mode: 'recording', rate: 1 });
    expect(decideSpeed({ ...base, recording: false })).toEqual({ mode: 'hold', rate: 2 });
    expect(decideSpeed({ ...base, recording: false, hold: false })).toEqual({ mode: 'adaptive', rate: 1.8 });
    expect(decideSpeed({ ...base, recording: false, hold: false, adaptiveOn: false })).toEqual({ mode: 'manual', rate: 1.5 });
  });

  it('Smart Adaptive without a plan leaves the chosen speed alone', () => {
    expect(decideSpeed({ ...base, recording: false, hold: false, adaptiveRate: null }).rate).toBe(1.5);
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
    const onOutsideControl = vi.fn();
    const speed = new SpeedController(1.5, onOutsideControl, () => now);
    const player = fakePlayer();
    speed.attach(player);
    for (let i = 0; i < 30; i++) {
      now += 50;
      player.rate = 3;
      speed.check();
    }
    expect(onOutsideControl).toHaveBeenCalledTimes(1);
    expect(player.rate).toBe(3);
    speed.setManual(1.25); // the student tries again
    expect(player.rate).toBe(1.25);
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

import type { YTPlayerInstance } from '../../lib/youtubeBridge';
import { distrustThisPage, originals } from './originals';
import { cleanSpeed, SpeedController, SpeedTarget } from './SpeedController';

type PitchVideo = HTMLVideoElement & { webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };

/** Connects a <video> to the controller. Returns a function that disconnects it. */
export function connectVideo(controller: SpeedController, el: HTMLVideoElement): () => void {
  const pitched = el as PitchVideo;
  pitched.preservesPitch = true;
  if ('webkitPreservesPitch' in pitched) pitched.webkitPreservesPitch = true;
  if ('mozPreservesPitch' in pitched) pitched.mozPreservesPitch = true;

  const target: SpeedTarget = {
    read: () => originals.rate(el),
    write: (rate) => originals.setRate(el, rate),
    force: (rate) => {
      distrustThisPage();
      originals.setRate(el, rate);
    },
    fit: cleanSpeed,
  };
  const check = () => controller.check();
  const events = ['ratechange', 'loadedmetadata', 'play', 'playing'] as const;
  events.forEach((name) => el.addEventListener(name, check));
  controller.attach(target);
  originals.setRate(el, controller.wanted());
  return () => {
    events.forEach((name) => el.removeEventListener(name, check));
    controller.detach(target);
  };
}

/** YouTube reports only `[1]` until a video has buffered, so that answer is ignored. */
const YOUTUBE_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function snapYouTubePlaybackRate(rate: number, available?: number[]): number {
  const usable = (available ?? []).filter((r) => Number.isFinite(r) && r > 0);
  const speeds = usable.length >= 2 ? usable : YOUTUBE_SPEEDS;
  return speeds.reduce((best, r) => (Math.abs(r - rate) < Math.abs(best - rate) ? r : best), speeds[0]);
}

export function connectYouTube(controller: SpeedController, player: YTPlayerInstance): () => void {
  const quietly = <T>(run: () => T): T | null => {
    try {
      return run();
    } catch {
      return null; // the embedded player is not ready or already gone
    }
  };
  const target: SpeedTarget = {
    read: () => quietly(() => player.getPlaybackRate?.() ?? null),
    write: (rate) => void quietly(() => player.setPlaybackRate(rate)),
    fit: (rate) => snapYouTubePlaybackRate(rate, quietly(() => player.getAvailablePlaybackRates?.()) ?? undefined),
  };
  controller.attach(target);
  return () => controller.detach(target);
}

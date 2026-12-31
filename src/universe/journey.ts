import type { Playlist } from '../types/player';
import type { Star } from './sky';

/** What Taara does when the sky opens. All numbers are places in the playlist. */
export interface Journey {
  /** From the star where she sat to the one where she sits down. Only one star: she stays there. */
  path: number[];
  /** The stars on her way that she lights up. */
  fresh: number[];
  /** The playlist is finished, and that was not celebrated yet. */
  isWon: boolean;
}

/** What a playlist remembers of the last look at the sky. */
export type LastLook = Pick<Playlist, 'lastSeenStarId' | 'lastSeenDone'>;

const isDone = (star: Star) => star.state === 'done' || star.state === 'earned';

/** The star where she waits: the open lecture, or the next one that is not finished. */
export function homeOf(stars: readonly Star[], currentId: string): number {
  const current = stars.findIndex((star) => star.video.id === currentId);
  if (current >= 0 && !isDone(stars[current])) return current;
  const next = stars.findIndex((star, i) => i > current && !isDone(star));
  const first = stars.findIndex((star) => !isDone(star));
  return next >= 0 ? next : first >= 0 ? first : stars.length - 1;
}

export function journeyOf(stars: readonly Star[], currentId: string, { lastSeenStarId, lastSeenDone }: LastLook): Journey {
  const home = homeOf(stars, currentId);
  const done = stars.filter(isDone).length;
  const from = stars.findIndex((star) => star.video.id === lastSeenStarId);
  const isNew = lastSeenDone === undefined ? 0 : done - lastSeenDone;
  const hasNew = from >= 0 && isNew > 0;
  const isWon = hasNew && done === stars.length;
  if (!hasNew || (from === home && !isWon)) return { path: [home], fresh: [], isWon: false };
  const by = home < from ? -1 : 1;
  const path = [from];
  while (path[path.length - 1] !== home) path.push(path[path.length - 1] + by);
  // She sat on a dark star, so the first finished ones on her way are the new ones. Others can be old already
  return { path, fresh: path.filter((i) => isDone(stars[i])).slice(0, isNew), isWon };
}

/** What the playlist remembers when she sits at her new place. */
export const lookOfNow = (stars: readonly Star[], home: number): Required<LastLook> => ({
  lastSeenStarId: stars[home].video.id,
  lastSeenDone: stars.filter(isDone).length,
});

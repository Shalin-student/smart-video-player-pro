import type { PlayerAppState, Playlist } from '../types/player';

/** A finished lecture counts like so many minutes. */
const LECTURE = 20;
const STEP = 15;

/** Points that a level needs: 60 for the second, then always a bit more. There is no last one. */
export const pointsForLevel = (level: number) => STEP * (level - 1) * (level + 2);

export interface Skill {
  level: number;
  points: number;
  from: number;
  next: number;
}

export function skillAt(points: number): Skill {
  let level = Math.max(1, Math.floor((-1 + Math.sqrt(9 + (4 * points) / STEP)) / 2));
  while (pointsForLevel(level + 1) <= points) level += 1;
  while (level > 1 && pointsForLevel(level) > points) level -= 1;
  return { level, points, from: pointsForLevel(level), next: pointsForLevel(level + 1) };
}

/** How good the student is in a playlist: honest minutes, and lectures that are finished. */
export function skillOf(playlist: Playlist, stats: PlayerAppState['dailyStats']): Skill {
  const seconds = Object.values(stats).reduce((sum, day) => {
    const own = day.byPlaylist?.[playlist.id];
    return sum + (own?.focus ?? own?.seconds ?? 0);
  }, 0);
  // Very old versions did not write down on which day a playlist was watched
  const all = seconds > 0 ? seconds : playlist.videos.reduce((sum, video) => sum + video.watchTime, 0);
  return skillAt(Math.floor(all / 60) + playlist.videos.filter((video) => video.earned).length * LECTURE);
}

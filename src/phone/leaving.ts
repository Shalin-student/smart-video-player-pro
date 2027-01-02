import { hashFor } from '../app/routes';
import { calculateStreaks } from '../lib/storage';
import type { PlayerAppState } from '../types/player';
import { toLocalDateKey } from '../utils/format';
import { tell } from './bridge';
import { readWishes } from './start';

/** The app rests now. Android gets what it needs for its daily reminder, and the last courses for a long press on the icon. */
export function tellBeforeLeaving({ dailyStats, game, settings, playlists }: PlayerAppState): void {
  const today = new Date();
  const { current, todaySeconds, todayQualified } = calculateStreaks(dailyStats, undefined, today, game?.frozen);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  tell('remind', {
    at: readWishes().remind,
    day: toLocalDateKey(today),
    goal: settings.dailyGoalMinutes,
    done: Math.floor(todaySeconds / 60),
    streak: current,
    /** The last day of the streak. */
    until: toLocalDateKey(todayQualified ? today : yesterday),
  });

  const last = playlists
    .filter(({ lastWatchedAt, lastVideoId }) => lastWatchedAt && lastVideoId)
    .sort((a, b) => b.lastWatchedAt!.localeCompare(a.lastWatchedAt!))
    .slice(0, 3);
  tell('shortcuts', { list: last.map(({ id, name, lastVideoId }) => ({ name, place: hashFor('player', id, lastVideoId!) })) });
}

import type { HonestDay } from './types';

/** Points for one honest minute, before the multiplier. */
export const XP_PER_MINUTE = 10;
export const XP_NOTE = 15;
export const XP_REVIEW = 5;
/** Only so many of them give points on one day. */
export const NOTES_A_DAY = 10;
export const REVIEWS_A_DAY = 60;
/** After ten hours, sleep helps more than another lecture. */
export const LONGEST_DAY_SEC = 10 * 3600;

/** One focus block: 25 minutes. A pause of up to 5 minutes belongs to it, for thinking and writing. */
export const BLOCK_SEC = 25 * 60;
export const SHORT_PAUSE_MS = 5 * 60_000;
/** After an hour without study, the combo starts again. */
export const COMBO_ENDS_MS = 60 * 60_000;

const STEPS: [blocks: number, times: number][] = [
  [6, 3],
  [4, 2],
  [2, 1.5],
];
export const multiplierOf = (combo: number) => STEPS.find(([blocks]) => combo >= blocks)?.[1] ?? 1;
/** How many blocks are missing for the next step, or null at the top. */
export function toNextStep(combo: number): { blocks: number; times: number } | null {
  const next = [...STEPS].reverse().find(([blocks]) => combo < blocks);
  return next ? { blocks: next[0] - combo, times: next[1] } : null;
}
/** The combo as it counts now. */
export const comboNow = (day: Pick<HonestDay, 'combo' | 'at'> | undefined, now: number) => (day && now - day.at <= COMBO_ENDS_MS ? day.combo : 0);

/** Points for a finished lecture. Long ones give more, up to two hours. */
export const xpForLecture = (minutes: number) => 50 + 2 * Math.round(Math.min(120, minutes));

export const emptyDay = (): HonestDay => ({
  focus: 0,
  hours: Array<number>(24).fill(0),
  xp: 0,
  longest: 0,
  run: 0,
  at: 0,
  combo: 0,
  top: 0,
  lectures: 0,
  notes: 0,
  reviews: 0,
  monk: 0,
});

import { rankAt, START_RATING } from './ranks';

export { START_RATING };

/**
 * How much one result can change. It falls quickly, and never to zero. With five hours a day, a new step comes every few
 * days also at the top, and GOD after some seven months.
 */
const weight = (rating: number) => 24 + 230 * Math.exp(Math.min(0, 700 - rating) / 480);
/** The first lectures count much more: an hour brings the first step, and four or five lectures the second rank. */
const push = (rating: number) => 880 * Math.max(0, 1 - (rating / 1250) ** 2) ** 1.5;
export const kFactor = (rating: number) => Math.round(weight(rating) + push(rating));

/** The chance to win against an opponent, from 0 to 1. The formula of Arpad Elo, as in chess. */
export const winChance = (mine: number, theirs: number) => 1 / (1 + 10 ** ((theirs - mine) / 400));

const EVEN_MINUTES = 180;
const SHORTEST = 2;
const LONGEST = 300;

/** Every lecture is an opponent. One of three hours is as strong as the student, a shorter one is weaker. */
export const strengthOf = (minutes: number, rating: number) =>
  rating + 400 * Math.log10(Math.max(SHORTEST, Math.min(LONGEST, minutes)) / EVEN_MINUTES);

/** Rating for a lecture that was watched to its end. `quality` goes from 0 to 1. */
export const gainFor = (rating: number, minutes: number, quality = 1) =>
  Math.max(1, Math.round(kFactor(rating) * (1 - winChance(rating, strengthOf(minutes, rating))) * quality));

/** Small fixed gains: a quest, a pure Monk session, a beaten boss. */
export const bonusFor = (rating: number, share: number) => Math.max(1, Math.round(kFactor(rating) * share));

/** About so many lectures of this length lead from one rating to another. */
export function lecturesTo(from: number, to: number, minutes: number): number {
  let count = 0;
  for (let rating = from; rating < to && count < 999; count++) rating += gainFor(rating, minutes, 0.95);
  return count;
}

/** After a week without study, nothing more is lost. */
const MOST_MISSED = 7;

/** What missed days cost. The first one of a week is free, and a rank that was reached once stays. */
export function afterMissedDays(rating: number, best: number, missed: number): number {
  const floor = Math.max(0, rankAt(best).from);
  let left = rating;
  for (let i = 0; i < Math.min(MOST_MISSED, missed); i++) left -= Math.max(1, Math.round(weight(left) / 16));
  return Math.max(Math.min(rating, floor), left);
}

import { rankAt } from './ranks';

/** Everybody starts here. */
export const START_RATING = 1000;

/** How much one result can change. High at the start, so the first ranks come quickly. Never zero, so it never ends. */
export function kFactor(rating: number): number {
  if (rating < 1200) return 80;
  if (rating < 1600) return 64;
  if (rating < 2100) return 48;
  return rating < 3000 ? 28 : 20;
}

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

/** After a week without study, nothing more is lost. */
const MOST_MISSED = 7;

/** What missed days cost. The first one of a week is free, and a rank that was reached once stays. */
export function afterMissedDays(rating: number, best: number, missed: number): number {
  const floor = Math.max(0, rankAt(best).from);
  let left = rating;
  for (let i = 0; i < Math.min(MOST_MISSED, missed); i++) left -= bonusFor(left, 1 / 16);
  return Math.max(Math.min(rating, floor), left);
}

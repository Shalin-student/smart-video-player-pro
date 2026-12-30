/** A title for a rating, in the colour that everybody knows from coding contests. */
export interface Rank {
  name: string;
  /** The lowest rating of this rank. */
  from: number;
  color: string;
}

export const RANKS: Rank[] = [
  { name: 'Newbie', from: 0, color: '#b6bcc6' },
  { name: 'Pupil', from: 1200, color: '#4ade80' },
  { name: 'Specialist', from: 1400, color: '#2dd4bf' },
  { name: 'Expert', from: 1600, color: '#60a5fa' },
  { name: 'Candidate Master', from: 1900, color: '#c084fc' },
  { name: 'Master', from: 2100, color: '#fbbf24' },
  { name: 'Grandmaster', from: 2400, color: '#fb7185' },
  { name: 'Legendary Grandmaster', from: 3000, color: '#f4511e' },
];

/** Above the last title there is a star for every further step, without an end. */
export const FIRST_STAR = 3200;
export const STAR_STEP = 200;

export interface RankNow extends Rank {
  /** 0 for the titles, then 1, 2, 3 … for ever. */
  star: number;
  /** Where the next rank begins, and its name. There is always one. */
  next: number;
  nextName: string;
  /** How much of the way to it is done, from 0 to 1. */
  part: number;
}

export const starsOf = (rating: number) => Math.max(0, Math.floor((rating - FIRST_STAR) / STAR_STEP) + 1);
const nameOf = (rank: Rank, star: number) => (star > 0 ? `${rank.name} ★${star}` : rank.name);

export function rankAt(rating: number): RankNow {
  const index = RANKS.reduce((found, rank, i) => (rating >= rank.from ? i : found), 0);
  const rank = RANKS[index];
  const star = starsOf(rating);
  const from = star > 0 ? FIRST_STAR + (star - 1) * STAR_STEP : rank.from;
  const isTop = index === RANKS.length - 1;
  const next = isTop ? FIRST_STAR + star * STAR_STEP : RANKS[index + 1].from;
  const nextName = isTop ? nameOf(rank, star + 1) : RANKS[index + 1].name;
  return { ...rank, name: nameOf(rank, star), from, star, next, nextName, part: Math.max(0, Math.min(1, (rating - from) / (next - from))) };
}

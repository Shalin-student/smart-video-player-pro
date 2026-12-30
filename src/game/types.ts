/** What a study day was worth, besides its plain watching time. Days from older versions do not have it. */
export interface HonestDay {
  /** Seconds of honest study: the lecture played, and the student was there. */
  focus: number;
  /** The same in minutes for each of the 24 hours, to race against this day later. */
  hours: number[];
  xp: number;
  /** Longest stretch without a real break, in seconds. */
  longest: number;
  /** The stretch that runs now, in seconds, and when it was seen last (ms since 1970). */
  run: number;
  at: number;
  /** Focus blocks and finished lectures in a row. They raise the multiplier. `top` is the highest of the day. */
  combo: number;
  top: number;
  /** Lectures that were really watched to the end. */
  lectures: number;
  notes: number;
  reviews: number;
  /** Minutes of pure Monk Mode sessions. */
  monk: number;
}

export type QuestKind = 'lecture' | 'lectures' | 'minutes' | 'notes' | 'reviews' | 'early' | 'ghost' | 'combo' | 'monk';
export interface Quest {
  kind: QuestKind;
  goal: number;
  xp: number;
  /** For `lecture`: which one. */
  videoId?: string;
  title?: string;
  done?: boolean;
}
export interface QuestDay {
  day: string;
  list: Quest[];
  /** All three are done: a box with a surprise. */
  box?: 'ready' | 'open';
}

/** The monster of a week. It loses one point for every honest minute. */
export interface BossWeek {
  /** Its Monday. */
  week: string;
  hp: number;
  /** The day on which it was beaten. */
  beaten?: string;
}

export type RecordKind = 'stretch' | 'day' | 'streak' | 'playlist';
export interface PersonalRecord {
  /** Seconds for `stretch` and `day`, days for `streak` and `playlist`. */
  value: number;
  day: string;
  name?: string;
}

export type ItemKind = 'palette' | 'party' | 'frame' | 'title';

/** Somebody whose code the student has pasted. */
export interface Friend {
  id: string;
  name: string;
  rating: number;
  /** Honest minutes in `week` (its Monday). */
  minutes: number;
  streak: number;
  week: string;
}

export type NewsKind =
  'welcome' | 'gain' | 'rank' | 'step' | 'quest' | 'boss' | 'record' | 'medal' | 'monk' | 'shield' | 'milestone' | 'level' | 'loss';
/** Something good that happened. It waits until no video plays. */
export interface News {
  id: number;
  kind: NewsKind;
  title: string;
  text?: string;
  xp?: number;
  rating?: number;
}

export interface GameState {
  /** The day that is open now. All days before it are closed: their XP is in `xp`. */
  day: string;
  xp: number;
  spent: number;
  rating: number;
  /** The highest rating ever. A rank that was reached once is never lost. */
  best: number;
  /** Which ladder the rating belongs to. Games from before the Indian ranks do not have it. */
  ladder?: number;
  /** The rating at the end of each day on which it changed. */
  history: [day: string, rating: number][];
  /** Shields in the bag, and the days that a shield has saved. */
  shields: number;
  frozen: string[];
  quests: QuestDay;
  boss: BossWeek;
  /** Beaten bosses of each month, like `2027-01`. They make its medal. */
  medals: Record<string, number>;
  questsDone: number;
  /** Pure Monk Mode sessions in a row. */
  iron: number;
  ironBest: number;
  records: Partial<Record<RecordKind, PersonalRecord>>;
  /** The step that each milestone has been paid for. */
  milestones: Record<string, number>;
  /** The level of each playlist that the student knows about already. */
  levels: Record<string, number>;
  owned: string[];
  wears: Partial<Record<ItemKind, string>>;
  /** Who this student is in the codes for friends. */
  me: string;
  friends: Friend[];
  news: News[];
}

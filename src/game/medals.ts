import { parseLocalDateKey } from '../lib/playlistAnalytics';

export const METALS = ['Not yet', 'Bronze', 'Silver', 'Gold', 'Diamond'];

/** What is on the medal of each month, from January on. */
export const SIGNS = ['kite', 'feather', 'flower', 'sun', 'mountain', 'rain', 'umbrella', 'flag', 'leaf', 'lamp', 'star', 'snow'] as const;
export type MedalSign = (typeof SIGNS)[number];

export interface Medal {
  month: string;
  /** Like "January 2027". */
  name: string;
  sign: MedalSign;
  /** 0: not yet. One beaten boss is bronze, four are diamond. */
  tier: number;
  metal: string;
  beaten: number;
}

/** The medal of a month. It can only be won in this month, and it stays for ever. */
export function medalOf(month: string, beaten: number): Medal {
  const date = parseLocalDateKey(`${month}-01`);
  const tier = Math.max(0, Math.min(METALS.length - 1, beaten));
  const name = date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return { month, name, sign: SIGNS[date.getMonth()], tier, metal: METALS[tier], beaten };
}

/** The shelf: every month from the first medal (or half a year ago) until now, the newest first. */
export function shelfOf(medals: Record<string, number>, today: string, least = 6): Medal[] {
  const now = parseLocalDateKey(today);
  const first = Object.keys(medals).sort()[0];
  const shelf: Medal[] = [];
  for (let ago = 0; ago < 240; ago++) {
    const date = new Date(now.getFullYear(), now.getMonth() - ago, 1);
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    if (ago >= least && (!first || month < first)) break;
    shelf.push(medalOf(month, medals[month] ?? 0));
  }
  return shelf;
}

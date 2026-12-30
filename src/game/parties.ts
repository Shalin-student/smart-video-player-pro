/** What flies over the picture when a lecture is finished. The signs are drawn by the player. */
export type PartySign = 'flower' | 'star' | 'spark' | 'dot' | 'plane' | 'coin' | 'rocket' | 'crown';
export interface Party {
  signs: PartySign[];
  colors: string[];
  /** Falls from above, or flies up from below. */
  rises?: boolean;
}

const PARTIES: Record<string, Party> = {
  'party-marigold': { signs: ['flower'], colors: ['#ff9f1c', '#ffbf00', '#ff7a00'] },
  'party-planes': { signs: ['plane'], colors: ['#ffffff', '#a5d8ff', '#ffe033'], rises: true },
  'party-coins': { signs: ['coin'], colors: ['#ffd60a', '#ffc300', '#ffe873'] },
  'party-rockets': { signs: ['rocket', 'spark'], colors: ['#ff6b6b', '#ffe033', '#74c0fc'], rises: true },
  'party-stars': { signs: ['star'], colors: ['#ffe033', '#fff3a3', '#ffd43b'] },
  'party-crowns': { signs: ['crown', 'spark'], colors: ['#ffd60a', '#ffe873', '#ff8fab'] },
};
const USUAL: Party = { signs: ['flower', 'star', 'spark', 'dot'], colors: ['var(--yellow)', 'var(--pink)', 'var(--mint)'] };

export const partyOf = (id: string | undefined): Party => PARTIES[id ?? ''] ?? USUAL;

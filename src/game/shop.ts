import type { PlayerAppState } from '../types/player';
import { balanceOf, openDay, Playing } from './engine';
import { isOnSale, itemOf } from './items';
import { MOST_SHIELDS } from './streak';
import type { ItemKind } from './types';

export type Refusal = 'unknown' | 'owned' | 'full' | 'money' | 'season';

/** Why this cannot be bought now, or null when it can. */
export function whyNot(state: Playing, id: string): Refusal | null {
  const item = itemOf(id);
  const { owned, shields, day } = state.game;
  if (!item) return 'unknown';
  if (item.kind === 'shield' ? shields >= MOST_SHIELDS : owned.includes(id)) return item.kind === 'shield' ? 'full' : 'owned';
  if (!isOnSale(item, day)) return 'season';
  return balanceOf(state) < item.price ? 'money' : null;
}

/** Pays with XP. A new thing is put on at once. Nothing changes when it cannot be bought. */
export function buy(state: PlayerAppState, id: string, now: Date): Playing {
  const next = openDay(state, now);
  const item = itemOf(id);
  if (!item || whyNot(next, id)) return next;
  const { game } = next;
  const spent = game.spent + item.price;
  if (item.kind === 'shield') return { ...next, game: { ...game, spent, shields: game.shields + 1 } };
  return { ...next, game: { ...game, spent, owned: [...game.owned, id], wears: { ...game.wears, [item.kind]: id } } };
}

/** Puts something on, or takes it off with null. Only what is owned. */
export function wear(state: PlayerAppState, kind: ItemKind, id: string | null): PlayerAppState {
  const { game } = state;
  if (!game || (id !== null && (!game.owned.includes(id) || itemOf(id)?.kind !== kind))) return state;
  const wears = { ...game.wears };
  if (id === null) delete wears[kind];
  else wears[kind] = id;
  return { ...state, game: { ...game, wears } };
}

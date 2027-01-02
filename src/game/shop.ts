// The shop of ages (plans/shop-and-depths.md, part A). Cesrium buys things
// for the runs after. The Chieftain's boosts are one shelf (heirlooms.ts);
// the ages add shelves of things first earned there. Something earned in an
// age is free in it, and bought once here to use everywhere else.
// Every item is one entry in SHOP, so adding or repricing one is a line.

import { kindMet } from './ages';
import { kindDef } from './kinds';
import { spendablePoints } from './legacy';
import { researchDef, tierOf } from './research';
import type { GameState, TraitId } from './state';
import { traitPrice, traitsOpen } from './traits';
import { TUNING } from './tuning';

export type ShelfId = 'depths' | 'dragons' | 'cataclysm';

export interface ShopItem {
  id: string;
  shelf: ShelfId;
  name: string;
  /** What buying it does. */
  text: string;
  /** How it's earned, shown before it is. */
  hint: string;
  /** Research finished (in its age) that earns it. */
  earnedBy: string;
  /** The research it adds to every other warren's tree. */
  research: string;
}

export const SHELVES: { id: ShelfId; name: string }[] = [
  { id: 'depths', name: 'The Depths' },
  { id: 'dragons', name: 'The Age of Dragons' },
  { id: 'cataclysm', name: 'The Age of Cataclysm' },
];

export const SHOP: ShopItem[] = [
  {
    id: 'brood-keeping',
    shelf: 'depths',
    name: 'Brood-keeping',
    text: 'Puts Brood-keeping in the research of every warren outside the Depths: kobolds arrive 30% faster once it is researched.',
    hint: 'Research Brood-keeping in the Depths once.',
    earnedBy: 'brood-keeping',
    research: 'surface-brood-keeping',
  },
  {
    id: 'deep-tactics',
    shelf: 'depths',
    name: 'Deep tactics',
    text: 'Puts Deep tactics in the research of every warren outside the Depths, after Siege tactics: raids +30% once it is researched.',
    hint: 'Research Deep tactics in the Depths once.',
    earnedBy: 'deep-tactics',
    research: 'surface-deep-tactics',
  },
];

export function shopItem(id: string): ShopItem | undefined {
  return SHOP.find((x) => x.id === id);
}

/** Cesrium it costs: perTier × the tier of the research it adds, where it sits in the tree (T, 1 Jan). */
export function shopPrice(item: ShopItem): number {
  const def = researchDef(item.research);
  return TUNING.shop.perTier * (def ? tierOf(def) : 1);
}

export function shopEarned(state: GameState, id: string): boolean {
  return state.legacy.shopEarned.includes(id);
}

export function shopOwned(state: GameState, id: string): boolean {
  return state.legacy.shopBought.includes(id);
}

/** Buy an earned item. It's kept for good, and its research is in the tree at once. */
export function buyShopItem(state: GameState, id: string): boolean {
  const item = shopItem(id);
  if (!item || !shopEarned(state, id) || shopOwned(state, id)) return false;
  const c = shopPrice(item);
  if (spendablePoints(state) < c - 1e-9) return false;
  state.legacy.points -= c;
  state.legacy.shopBought.push(id);
  return true;
}

/** Note items earned by research finished this run. Cheap: a few lookups. */
export function shopStep(state: GameState): void {
  const done = state.research.done;
  if (!done.length) return;
  for (const item of SHOP) if (!shopEarned(state, item.id) && done.includes(item.earnedBy)) state.legacy.shopEarned.push(item.id);
}

/** Shelves with something on them (earned or not): a shelf shows once anything on it can be earned. */
export function shelvesShown(): ShelfId[] {
  // the Age of Dragons sells kinds of dragon, which aren't ShopItems
  return SHELVES.map((s) => s.id).filter((id) => id === 'dragons' || SHOP.some((x) => x.shelf === id));
}

/** Buy a dragon kind, once one has been beaten: eggs can hatch as it in any age. */
export function buyKind(state: GameState, id: string): boolean {
  const own = state.legacy.dragons.kinds;
  const c = TUNING.dragons.kinds.price;
  if (!kindDef(id) || own.includes(id) || !kindMet(state, id) || spendablePoints(state) < c - 1e-9) return false;
  state.legacy.points -= c;
  own.push(id);
  return true;
}

/** Buy a level of a kobold trait (B3), if a level is open. */
export function buyTrait(state: GameState, id: TraitId): boolean {
  if (traitsOpen(state) <= 0) return false;
  const c = traitPrice(state);
  if (spendablePoints(state) < c - 1e-9) return false;
  state.legacy.points -= c;
  state.legacy.traits[id] = (state.legacy.traits[id] ?? 0) + 1;
  return true;
}

// Dragon forms. At Elder the dragon takes the form of the metal it ate most
// since Adult (plain meat counts as copper), and the form helps the warren for
// the rest of the run. Jewelled is a modifier on top of any form. The first
// time a form appears it goes in the bestiary, which every later run keeps.
// Each form also earns a rank of a gift; the line keeps those in a later step.

import { METALS, type MetalId } from './data';
import type { GameState } from './state';
import { TUNING } from './tuning';

export interface FormDef {
  id: string;
  name: string;
  /** What it does for this run. */
  text: string;
  /** The gift it earns a rank of. */
  gift: string;
}

const F = TUNING.forms;

export const DRAGON_FORMS: Record<MetalId, FormDef> = {
  copper: { id: 'copper', name: 'Copper dragon', text: `The Chief's habits are ${F.copperChief * 100}% stronger.`, gift: 'magpie-eyed' },
  silver: { id: 'silver', name: 'Silver dragon', text: `The shamans refine ×${F.silverRefine} as fast.`, gift: 'silver-tongued' },
  gold: { id: 'gold', name: 'Gold dragon', text: `Appeal +${F.goldAppeal}.`, gift: 'gold-hungry' },
  platinum: { id: 'platinum', name: 'Platinum dragon', text: 'The Chief and every elder can earn one more habit or trick.', gift: 'platinum-throated' },
};

export const JEWELLED: FormDef = { id: 'jewelled', name: 'Jewelled', text: `Gems turn up ×${TUNING.jewelledGems}.`, gift: 'sharp-eyed' };

/** Gifts: what a form leaves in the line. Their effects come with the bloodline. */
export const GIFTS: { id: string; name: string }[] = [
  { id: 'magpie-eyed', name: 'Magpie-eyed' },
  { id: 'silver-tongued', name: 'Silver-tongued' },
  { id: 'gold-hungry', name: 'Gold-hungry' },
  { id: 'platinum-throated', name: 'Platinum-throated' },
  { id: 'sharp-eyed', name: 'Sharp-eyed' },
];

export function giftName(id: string): string {
  return GIFTS.find((g) => g.id === id)?.name ?? id;
}

/** The form the dragon would take now: the metal it has eaten most hours of since Adult (plain meat counts as copper). */
export function formFromSeasoning(state: GameState): MetalId {
  const h = state.dragon.seasoned;
  let best: MetalId = 'copper';
  let most = (h.copper ?? 0) + (h.none ?? 0);
  for (const m of METALS) {
    const x = m === 'copper' ? most : (h[m] ?? 0);
    if (x > most) {
      best = m;
      most = x;
    }
  }
  return best;
}

export function hasForm(state: GameState, m: MetalId): boolean {
  return state.dragon.form === m;
}

/** "Jewelled gold dragon", "Copper dragon", or null before Elder (and not jewelled). */
export function formName(state: GameState, jewelled: boolean): string | null {
  const f = state.dragon.form ? DRAGON_FORMS[state.dragon.form].name : null;
  if (!jewelled) return f;
  return f ? `Jewelled ${f.toLowerCase()}` : 'Jewelled';
}

/** Note a form or modifier in the bestiary and the run's gifts. Returns true the first time it's ever seen. */
export function recordForm(state: GameState, def: FormDef): boolean {
  const leg = state.legacy;
  if (!leg.earned.includes(def.gift)) leg.earned.push(def.gift);
  if (leg.bestiary.includes(def.id)) return false;
  leg.bestiary.push(def.id);
  return true;
}

/** How many perks the Chief and each elder can earn: one more with a Platinum dragon. */
export function perkCap(state: GameState): number {
  return TUNING.elderPerks + (hasForm(state, 'platinum') ? 1 : 0);
}

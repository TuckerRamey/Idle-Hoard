// The crafting elder: once researched, a named kobold takes the seat at the
// crafting bench and spends their time turning iron and wood into expedition
// kits (which make discoveries safer) or, later, raid gear (which makes the
// kobolds who go raiding stronger and harder to kill).

import { elderOf, CRAFTER } from './named';
import { perkCount } from './perks';
import { mult, unlocked } from './research';
import { forgeIronCut, forgeSpeed } from './rooms';
import { working } from './economy';
import { adaptBonus } from './sites';
import type { GameState } from './state';
import { TUNING } from './tuning';

export function crafter(state: GameState) {
  return unlocked(state, 'crafter') ? elderOf(state, CRAFTER) : undefined;
}

export function craftCost(mode: 'kits' | 'gear', state?: GameState) {
  const c = mode === 'kits' ? TUNING.kitCost : TUNING.gearCost;
  const save = state ? (1 - TUNING.perk.scrapSaver * perkCount(state, CRAFTER, 'scrap-saver')) * (mode === 'gear' ? 1 - forgeIronCut(state) : 1) * mult(state, 'gearIron') : 1;
  return { iron: Math.ceil(c.iron * save), wood: c.wood };
}

/** Why the bench is idle, or null if it's working. */
export function craftBlocked(state: GameState): 'no-crafter' | 'iron' | 'wood' | null {
  if (!crafter(state)) return 'no-crafter';
  const c = craftCost(state.craft.mode, state);
  if (state.res.iron < c.iron) return 'iron';
  if (state.res.wood < c.wood) return 'wood';
  return null;
}

export function setCraft(state: GameState, mode: 'kits' | 'gear'): boolean {
  if (mode === 'gear' && !unlocked(state, 'gear')) return false;
  if (state.craft.mode === mode) return false;
  state.craft.mode = mode;
  return true;
}

/** `hours` of the crafter's time (already slowed by food). */
export function craftStep(state: GameState, hours: number, _t: number): string[] {
  if (!(hours > 0) || !crafter(state)) return [];
  if (state.craft.mode === 'gear' && !unlocked(state, 'gear')) state.craft.mode = 'kits';
  const c = craftCost(state.craft.mode, state);
  // work only goes in while there's enough for the next piece, so nothing is half paid for
  if (state.res.iron < c.iron || state.res.wood < c.wood) return [];
  state.craft.progress += hours * TUNING.craftPerHour * (1 + TUNING.perk.quickHands * perkCount(state, CRAFTER, 'quick-hands')) * (1 + forgeSpeed(state)) * (adaptBonus(state, 'lava-blooded') || 1) * (working(state, 'heat-forge') > 0 ? TUNING.depths.heatForge : 1);
  while (state.craft.progress >= 1 && state.res.iron >= c.iron && state.res.wood >= c.wood) {
    state.craft.progress -= 1;
    state.res.iron -= c.iron;
    state.res.wood -= c.wood;
    if (state.craft.mode === 'kits') state.kits += 1;
    else state.gear += 1;
  }
  return [];
}

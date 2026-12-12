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
import type { CraftMode, GameState } from './state';
import { runedKnown } from './depths';
import { TUNING } from './tuning';

export function crafter(state: GameState) {
  return unlocked(state, 'crafter') ? elderOf(state, CRAFTER) : undefined;
}

export function craftCost(mode: CraftMode, state?: GameState) {
  const c: { iron: number; wood: number; platinum?: number } =
    mode === 'kits' ? TUNING.kitCost : mode === 'runed' ? TUNING.runedCost : TUNING.gearCost;
  const save = state
    ? (1 - TUNING.perk.scrapSaver * perkCount(state, CRAFTER, 'scrap-saver')) *
      (mode !== 'kits' ? 1 - forgeIronCut(state) : 1) *
      mult(state, 'gearIron')
    : 1;
  return { iron: Math.ceil(c.iron * save), wood: c.wood, platinum: c.platinum ?? 0 };
}

/** Can the bench make this? Raid gear needs its research, runed kit a deep relic. */
export function craftOpen(state: GameState, mode: CraftMode): boolean {
  if (mode === 'gear') return unlocked(state, 'gear');
  if (mode === 'runed') return unlocked(state, 'gear') && runedKnown(state);
  return true;
}

function canPay(state: GameState, c: ReturnType<typeof craftCost>): boolean {
  return state.res.iron >= c.iron && state.res.wood >= c.wood && state.res.platinum >= c.platinum;
}

/** Why the bench is idle, or null if it's working. */
export function craftBlocked(state: GameState): 'no-crafter' | 'iron' | 'wood' | 'platinum' | null {
  if (!crafter(state)) return 'no-crafter';
  const c = craftCost(state.craft.mode, state);
  if (state.res.iron < c.iron) return 'iron';
  if (state.res.wood < c.wood) return 'wood';
  if (state.res.platinum < c.platinum) return 'platinum';
  return null;
}

export function setCraft(state: GameState, mode: CraftMode): boolean {
  if (!craftOpen(state, mode)) return false;
  if (state.craft.mode === mode) return false;
  state.craft.mode = mode;
  return true;
}

/** `hours` of the crafter's time (already slowed by food). */
export function craftStep(state: GameState, hours: number, _t: number): string[] {
  if (!(hours > 0) || !crafter(state)) return [];
  if (!craftOpen(state, state.craft.mode)) state.craft.mode = 'kits';
  const c = craftCost(state.craft.mode, state);
  // work only goes in while there's enough for the next piece, so nothing is half paid for
  if (!canPay(state, c)) return [];
  state.craft.progress +=
    hours *
    TUNING.craftPerHour *
    (1 + TUNING.perk.quickHands * perkCount(state, CRAFTER, 'quick-hands')) *
    (1 + forgeSpeed(state)) *
    (adaptBonus(state, 'lava-blooded') || 1) *
    (working(state, 'heat-forge') > 0 ? TUNING.depths.heatForge : 1);
  while (state.craft.progress >= 1 && canPay(state, c)) {
    state.craft.progress -= 1;
    state.res.iron -= c.iron;
    state.res.wood -= c.wood;
    state.res.platinum -= c.platinum;
    if (state.craft.mode === 'kits') state.kits += 1;
    else if (state.craft.mode === 'runed') state.runed += 1;
    else state.gear += 1;
  }
  return [];
}

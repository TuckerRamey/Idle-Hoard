// The special metals (plans/crafting.md 2b): who knows how to make them, and
// how hot the dragon's fire is. The dust, the pile and the gear itself are
// the workshop's (craft.ts).

import { targetDef, type TargetDef } from './data';
import { adamantiteKnown } from './depths';
import { mult } from './research';
import type { Alloy, GameState } from './state';
import { TUNING } from './tuning';

const A = TUNING.alloys;

/** Do the kobolds know how to make it? Mithril from beating the dwarf hold, adamantite from a deep relic. Both are kept for good. */
export function recipeKnown(state: GameState, metal: Alloy): boolean {
  return metal === 'mithril' ? state.legacy.beaten.includes(A.mithrilFrom) : adamantiteKnown(state);
}

/** Heat for each pace of a dragon this big, before the kiln. */
function stageHeat(size: number): number {
  let heat = 1;
  for (const s of A.stages) if (size >= s.from - 1e-9) heat = s.heat;
  return heat;
}

/** Degrees a dragon this big reaches: its size × its stage × the kiln. */
export function heatAt(size: number, kiln = 1): number {
  return size * stageHeat(size) * kiln * A.degrees;
}

/** How hot this warren's dragon can get a pile, in degrees. */
export function dragonHeat(state: GameState): number {
  return state.dragon.hatched ? heatAt(state.dragon.size, mult(state, 'kiln')) : 0;
}

export function hotEnough(state: GameState, metal: Alloy): boolean {
  return dragonHeat(state) >= A.metals[metal].heat - 1e-6;
}

/** The smallest dragon that can make a metal, with this kiln. */
export function sizeFor(metal: Alloy, kiln = 1): number {
  for (const [i, s] of A.stages.entries()) {
    const size = Math.max(s.from, Math.ceil(A.metals[metal].heat / (s.heat * kiln * A.degrees) - 1e-6));
    const next = A.stages[i + 1]?.from ?? Infinity;
    if (size < next) return size;
  }
  return Infinity;
}

/** Can a win at this place bring this metal's dust? */
export function dustAt(target: TargetDef, metal: Alloy): boolean {
  return !!target.deep || target.power >= (targetDef(A.metals[metal].from)?.power ?? Infinity);
}

/** Sets one fire can heat for a dragon this big. */
export function fireHolds(size: number, metal: Alloy): number {
  return Math.max(1, Math.floor(size / A.metals[metal].perPaces));
}

/** What's keeping the dragon from breathing on the pile, or null if it can. */
export function fireBlocked(state: GameState, t: number): 'egg' | 'away' | 'resting' | 'hungry' | null {
  const d = state.dragon;
  if (!d.hatched) return 'egg';
  if (d.raid) return 'away';
  if (t < d.restUntil) return 'resting';
  return d.why === 'hungry' ? 'hungry' : null;
}

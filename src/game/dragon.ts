// The dragon. The egg hatches once the hoard is worth enough. After that it
// grows for as long as it's happy: fed on meat, with a hoard big enough for
// its size, and room in the lair. The bigger it gets, the more meat and the
// much bigger a hoard it needs. At Adult the hoard it needs rises more gently,
// but it grows at a quarter speed unless the kobolds season its meat with
// metal (Spiced meat), which costs a little of the hoard each day.

import { nth } from './dice';
import { DRAGON_LOOKS, GEMS, type MetalId, METALS, resourceDef } from './data';
import { friendGrow, scaleGrow, scaleMeat } from './heirlooms';
import { kogoatRoomBonus } from './kogoat';
import { mult, researchOpen, unlocked } from './research';
import type { GameState, Seasoning } from './state';
import { TUNING } from './tuning';
import { fattened } from './ways';

/** Meat per hour the dragon eats at its size while it isn't growing (stuck on the hoard or the lair). */
export function meatNeed(state: GameState, size = state.dragon.size): number {
  if (!state.dragon.hatched) return 0;
  return TUNING.meatPerPace * size ** TUNING.meatExponent * mult(state, 'dragonMeat') * scaleMeat(state) * (fattened(state) ? TUNING.ways.fatMeat : 1);
}

/**
 * Meat per hour while it grows: the resting amount × its growth boosts
 * (research, the Kogoat on the hoard, heirlooms, Dragon-friend), so meat per
 * pace grown stays the same. Past Adult the seasoning's speed-up (and plain
 * meat's slow-down) doesn't count, and nor does a Fattener's, who feeds it
 * double whether it grows or not.
 */
export function meatGrowing(state: GameState, size = state.dragon.size): number {
  return (meatNeed(state, size) * growBoost(state)) / fatGrow(state);
}

/** What it eats an hour right now: the growing amount unless something other than meat stops it growing. */
export function meatNow(state: GameState): number {
  const why = state.dragon.why;
  return why === 'hoard' || why === 'lair' ? meatNeed(state) : meatGrowing(state);
}

/** Every growth boost but the past-Adult seasoning: ×1 with none. */
export function growBoost(state: GameState): number {
  // the Kogoat on the hoard: the dragon grows faster, mostly out of spite
  return mult(state, 'grow') * scaleGrow(state) * friendGrow(state) * (1 + kogoatRoomBonus(state, 'lair')) * fatGrow(state);
}

/** A Fattener in the pens: it grows faster. */
function fatGrow(state: GameState): number {
  return fattened(state) ? 1 + TUNING.ways.fatGrow : 1;
}

/** Is it Adult yet? */
export function isAdult(state: GameState, size = state.dragon.size): boolean {
  return state.dragon.hatched && size >= TUNING.adultSize - 1e-9;
}

/** Worth of metal the seasoning eats an hour at the dragon's size. */
export function seasonWorthPerHour(state: GameState): number {
  return (hoardNeed(state.dragon.size) * TUNING.seasonCostPerDay) / 24;
}

/** How much of a metal the seasoning eats an hour. */
export function seasonCost(state: GameState, metal: MetalId): number {
  return seasonWorthPerHour(state) / resourceDef(metal).value!;
}

/**
 * The seasoning going into its meat right now: the chosen metal, or if that's
 * run out the next one down the kobolds have an hour of, else plain meat.
 */
export function seasoningNow(state: GameState): Seasoning {
  const chosen = state.dragon.seasoning;
  if (chosen === 'none' || !unlocked(state, 'seasoning')) return 'none';
  // the chosen metal, then each one below it
  for (const m of METALS.slice(0, METALS.indexOf(chosen) + 1).reverse()) if (state.res[m] >= seasonCost(state, m)) return m;
  return 'none';
}

// ---------- the gem garnish and the jewelled hide ----------

/** Gem kinds set in its hide this run: each one it has eaten jewelEaten of. */
export function jewels(state: GameState): string[] {
  return GEMS.filter((g) => (state.dragon.eaten[g.id] ?? 0) >= TUNING.jewelEaten).map((g) => g.id);
}

/** Shine from the jewels in its hide (1 with none). */
export function jewelShine(state: GameState): number {
  return 1 + TUNING.jewelShine * jewels(state).length;
}

/** Jewelled: enough jewels in its hide, on top of whatever form it takes. */
export function isJewelled(state: GameState): boolean {
  return jewels(state).length >= TUNING.jewelledAt;
}

/** Hoard worth it needs to keep growing at a size: ×hoardNeedGrowth every step, then more gently past Adult. */
export function hoardNeed(size: number): number {
  const steep = Math.min(Math.max(0, size - TUNING.hatchSize), TUNING.adultSize - TUNING.hatchSize);
  const gentle = Math.max(0, size - TUNING.adultSize);
  return (
    TUNING.hoardNeedBase *
    TUNING.hoardNeedGrowth ** (steep / TUNING.hoardNeedStep) *
    TUNING.adultNeedGrowth ** (gentle / TUNING.hoardNeedStep)
  );
}

/** The biggest it can grow to with the hoard it has now. */
export function sizeForHoard(worth: number): number {
  if (worth < TUNING.hoardNeedBase) return TUNING.hatchSize;
  const atAdult = hoardNeed(TUNING.adultSize);
  if (worth <= atAdult)
    return TUNING.hatchSize + (TUNING.hoardNeedStep * Math.log(worth / TUNING.hoardNeedBase)) / Math.log(TUNING.hoardNeedGrowth);
  return TUNING.adultSize + (TUNING.hoardNeedStep * Math.log(worth / atAdult)) / Math.log(TUNING.adultNeedGrowth);
}

export function look(size: number) {
  let l = nth(DRAGON_LOOKS, 0);
  for (const x of DRAGON_LOOKS) if (size >= x.from) l = x;
  return l;
}

/** Seconds until research opens, or 0 once it has (or null before hatching). */
/** Paces the dragon must still grow before it teaches science: 0 once taught, null while an egg. */
export function researchPacesLeft(state: GameState): number | null {
  if (researchOpen(state)) return 0;
  if (!state.dragon.hatched) return null;
  return Math.max(0, TUNING.researchSize - state.dragon.size);
}

// The dragon. The egg hatches once the hoard is worth enough. After that it
// grows for as long as it's happy: fed on meat, with a hoard big enough for
// its size, and room in the lair. There are no stages to wait for; the bigger
// it gets, the more meat and the much bigger a hoard it needs.

import { DRAGON_LOOKS } from './data';
import { hoardPaces, hoardValue, lairUsable } from './economy';
import { raidReturn } from './raids';
import { kogoatRoomBonus } from './kogoat';
import { friendGrow, scaleGrow, scaleMeat } from './heirlooms';
import { mult, openResearch, researchOpen } from './research';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';

/** Meat per hour the dragon eats at its size. */
export function meatNeed(state: GameState, size = state.dragon.size): number {
  if (!state.dragon.hatched) return 0;
  return TUNING.meatPerPace * size ** TUNING.meatExponent * mult(state, 'dragonMeat') * scaleMeat(state);
}

/** Paces an hour it grows while happy. */
export function growRate(state: GameState): number {
  // the Kogoat on the hoard: the dragon grows faster, mostly out of spite
  return TUNING.growPerHour * mult(state, 'grow') * scaleGrow(state) * friendGrow(state) * (1 + kogoatRoomBonus(state, 'lair'));
}

/** Hoard worth it needs to keep growing at a size. */
export function hoardNeed(size: number): number {
  return TUNING.hoardNeedBase * TUNING.hoardNeedGrowth ** (Math.max(0, size - TUNING.hatchSize) / TUNING.hoardNeedStep);
}

/** The biggest the lair lets it be, with the hoard taking its share first. */
export function lairRoom(state: GameState): number {
  return Math.max(0, lairUsable(state) - hoardPaces(state));
}

/** The biggest it can grow to with the hoard it has now. */
export function sizeForHoard(worth: number): number {
  if (worth < TUNING.hoardNeedBase) return TUNING.hatchSize;
  return TUNING.hatchSize + (TUNING.hoardNeedStep * Math.log(worth / TUNING.hoardNeedBase)) / Math.log(TUNING.hoardNeedGrowth);
}

export function look(size: number) {
  let l = DRAGON_LOOKS[0];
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

export interface DragonStepResult {
  lines: string[];
  died: number;
  hatched: boolean;
}

export function dragonStep(state: GameState, dt: number, t: number, rand: () => number): DragonStepResult {
  const out: DragonStepResult = { lines: [], died: 0, hatched: false };
  const d = state.dragon;
  if (!d.hatched) {
    if (hoardValue(state) >= TUNING.hatchWorth) {
      d.hatched = true;
      d.hatchedAt = t;
      d.size = TUNING.hatchSize;
      out.hatched = true;
      out.lines.push('The egg cracks! A wyrmling curls up on the copper, and looks around for something to eat.');
    }
    return out;
  }
  if (d.raid) {
    if (t >= d.raid.until) {
      const r = raidReturn(state, t, rand);
      out.lines.push(...r.lines);
      out.died += r.died;
    } else {
      d.why = 'away';
      return out;
    }
  }
  const h = dt / HOUR;
  // it eats whether or not it grows
  const want = meatNeed(state) * h;
  const fed = state.res.meat >= want - 1e-9;
  state.res.meat = Math.max(0, state.res.meat - want);
  if (!fed) d.why = 'hungry';
  else if (hoardValue(state) < hoardNeed(d.size)) d.why = 'hoard';
  else if (d.size >= lairRoom(state) - 1e-9) d.why = 'lair';
  else if (t < d.restUntil) d.why = 'resting';
  else d.why = null;
  if (d.why === null || d.why === 'resting') {
    const before = look(d.size);
    d.size = Math.min(lairRoom(state), d.size + growRate(state) * h);
    const after = look(d.size);
    if (after !== before) {
      out.lines.push(`The dragon has grown into ${/^[AEIOU]/.test(after.name) ? 'an' : 'a'} ${after.name.toLowerCase()}.`);
    }
    if (d.why === 'resting') d.why = null;
  }
  if (!researchOpen(state) && d.size >= TUNING.researchSize - 1e-9 && openResearch(state)) {
    out.lines.push('The dragon explained the scientific method. The kobolds took notes, ate some of the notes, and opened a laboratory.');
  }
  return out;
}

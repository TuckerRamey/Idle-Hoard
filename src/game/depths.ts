// The Depths (plan section 6, step 6): an underdark below the surface sites.
// The Deep gate grand work opens it, for a line holding enough adaptations at
// rank 2, one of them Fire-hardened. A Depths warren never moves the eras or
// generations on: it takes its parent's place in the Line. Nobody wanders in,
// so it starts with a founding band and grows from its brood room. Every
// danger is worse down there and grows with each depth, and kobolds eat more.

import type { GameState } from './state';
import { TUNING } from './tuning';
import { workDone } from './works';

const D = TUNING.depths;

export const DEPTHS = 'depths';

/** Does the line (this bloodline) qualify to settle in the Depths? */
export function deepLine(bloodline: Record<string, number>): boolean {
  const strong = Object.entries(bloodline).filter(([id, r]) => ADAPTATION_IDS.has(id) && r >= D.rank);
  return strong.length >= D.adaptations && (bloodline['fire-hardened'] ?? 0) >= D.rank;
}
// written out so this file needn't import sites (which imports it)
const ADAPTATION_IDS = new Set(['fire-hardened', 'webbed-feet', 'rune-marked', 'lava-blooded', 'storm-born', 'darksight', 'gills']);

/** Can a warren of this era and bloodline settle in the Depths? */
export function depthsOpen(state: GameState, era: number, bloodline: Record<string, number>): boolean {
  return workDone(state, 'gate') && era >= 3 && deepLine(bloodline);
}

/** How deep this warren is (0 on the surface). */
export function depthOf(state: GameState): number {
  return state.legacy.site === DEPTHS ? Math.max(1, state.legacy.depth) : 0;
}

/** Every danger down here: ×1.5 at depth 1 and ×1.2 more a depth. */
export function depthDanger(state: GameState, depth = depthOf(state)): number {
  if (depth <= 0) return 1;
  // Darksight: the line sees in the dark (read straight off the bloodline, so this file needn't import sites)
  const r = Math.min(3, state.legacy.bloodline.darksight ?? 0);
  return D.danger * D.dangerRise ** (depth - 1) * (1 - (r ? TUNING.adaptations.darksight[r - 1] : 0));
}

/** Kobolds eat ×1.1 more a depth below the first. */
export function depthEat(state: GameState, depth = depthOf(state)): number {
  return depth > 0 ? D.eatRise ** (depth - 1) : 1;
}

/** Legacy points ×(1 + 0.25 × the depth reached). */
export function depthPoints(state: GameState): number {
  return 1 + D.pointsPerDepth * depthOf(state);
}

/** A new Depths warren: the founding band, a den with beds for them, at this depth. */
export function enterDepths(state: GameState, depth = 1) {
  state.legacy.depth = Math.max(1, Math.floor(depth));
  state.idle += D.foundingBand;
  state.rooms.den.size = Math.max(state.rooms.den.size, D.foundingBand * TUNING.pacesPerBed);
  if (state.rooms.fields) state.rooms.fields.size = Math.max(state.rooms.fields.size, D.fieldsStart);
}

// ---------- going down ----------

/** The dragon's size a depth asks for. */
export function goalSize(depth: number): number {
  return D.goalSize + D.goalPerDepth * (Math.max(1, depth) - 1);
}

/** Exploring points to find the next stair down from a depth. */
export function stairCost(state: GameState, depth = depthOf(state)): number {
  return D.stairPoints * D.stairRise ** (Math.max(1, depth) - 1);
}

/** Has this warren finished its depth: the dragon big enough, and the stair found? */
export function depthDone(state: GameState): boolean {
  return depthOf(state) > 0 && state.legacy.stairFound && state.dragon.size >= goalSize(depthOf(state)) - 1e-9;
}

/** Explorers' points also go toward the next stair. Returns a chronicle line when it's found. */
export function stairStep(state: GameState, points: number): string | null {
  const leg = state.legacy;
  if (depthOf(state) === 0 || leg.stairFound || !(points > 0)) return null;
  leg.stairPts += points;
  if (leg.stairPts < stairCost(state)) return null;
  leg.stairFound = true;
  return `The explorers found a stair going down, cut into the rock by someone with very small feet a very long time ago. It goes to depth ${depthOf(state) + 1}.`;
}

/** The first top-of-band depth at or above `depth` (1, 4, 7...). */
export function bandTop(depth: number): number {
  return Math.floor((Math.max(1, depth) - 1) / D.band) * D.band + 1;
}

/** Relics held: a fight's kobolds ×1.1 each, on every line. */
export function relicMight(state: GameState): number {
  return D.relicMight ** state.legacy.relics.length;
}

/** Does the line know how to make runed kit (the relic for finishing depth 3)? */
export function runedKnown(state: GameState): boolean {
  return state.legacy.relics.includes(D.runedDepth);
}

/** Rich seams: discoveries down here hold more... */
export function seamSize(state: GameState): number {
  return 1 + D.seamsSize * depthOf(state);
}

/** ...and are worked faster. */
export function seamSpeed(state: GameState): number {
  return 1 + D.seamsSpeed * depthOf(state);
}

/** A depth finished for the first time ever is a relic. Returns chronicle lines. */
export function depthsStep(state: GameState): string[] {
  const d = depthOf(state);
  if (!d || !depthDone(state) || state.legacy.relics.includes(d)) return [];
  state.legacy.relics.push(d);
  const runed = d === D.runedDepth ? ' Scratched on its back is a way of beating runes into iron. Every warren can make runed kit from now on.' : '';
  return [`The kobolds brought back something from depth ${d} that nobody has ever held before: a relic. Kobolds of every line will fight a little harder for knowing it exists.${runed}`];
}

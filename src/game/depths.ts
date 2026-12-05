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
  return depth > 0 ? D.danger * D.dangerRise ** (depth - 1) : 1;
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

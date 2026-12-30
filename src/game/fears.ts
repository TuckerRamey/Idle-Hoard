// The fear wall. Kobolds are afraid of most things, and every new way one of
// them dies gets carved on the wall by the den the first time it happens,
// with a tally after. Flavor only.

import type { GameState } from './state';
import { pick } from './dice';

/**
 * Count a kobold lost to `cause` at `where`. Returns a chronicle line when
 * it's a new fear for the wall, or null.
 */
/** "the copper seam by the Black Pool": a place as it reads mid-sentence, keeping proper names. */
export function thePlace(where: string): string {
  const w = where.charAt(0).toLowerCase() + where.slice(1);
  return w.startsWith('the ') ? w : `the ${w}`;
}

export function recordDeath(state: GameState, cause: string, where: string, t: number): string | null {
  state.losses.died += 1;
  const rec = state.fears[cause];
  if (rec) {
    rec.count += 1;
    return null;
  }
  state.fears[cause] = { count: 1, firstAt: t, where };
  return `A kobold was lost to ${cause} at ${thePlace(where)}. The others carved a new fear on the wall: fear of ${cause}.`;
}

/** A new fear for the wall that nobody had to die of. True if it wasn't there yet. */
export function carveFear(state: GameState, cause: string, where: string, t: number): boolean {
  if (state.fears[cause]) return false;
  state.fears[cause] = { count: 1, firstAt: t, where };
  return true;
}

export function pickCause(causes: string[], rand: () => number): string {
  return pick(causes, rand);
}

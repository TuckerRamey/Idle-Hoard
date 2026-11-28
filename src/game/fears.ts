// The fear wall. Kobolds are afraid of most things, and every new way one of
// them dies gets carved on the wall by the den the first time it happens,
// with a tally after. Flavor only.

import type { GameState } from './state';

/**
 * Count a kobold lost to `cause` at `where`. Returns a chronicle line when
 * it's a new fear for the wall, or null.
 */
export function recordDeath(state: GameState, cause: string, where: string, t: number): string | null {
  state.losses.died += 1;
  const rec = state.fears[cause];
  if (rec) {
    rec.count += 1;
    return null;
  }
  state.fears[cause] = { count: 1, firstAt: t, where };
  return `A kobold was lost to ${cause} at the ${where.toLowerCase()}. The others carved a new fear on the wall: fear of ${cause}.`;
}

export function pickCause(causes: string[], rand: () => number): string {
  return causes[Math.floor(rand() * causes.length) % causes.length];
}

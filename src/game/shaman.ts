// Shamans: their whole power is refining. Copper into silver, then (after much
// harder research) silver into gold and gold into platinum. Each piece takes a
// little less than its worth in the metal below, so refining raises the
// hoard's worth. Research makes them better at it.

import { resourceDef, type MetalId } from './data';
import { mult, unlocked } from './research';
import type { GameState } from './state';
import { TUNING } from './tuning';

/** The refining steps the shamans know, lowest first. */
export function tiers(state: GameState): [MetalId, MetalId][] {
  const out: [MetalId, MetalId][] = [];
  if (unlocked(state, 'silver')) out.push(['copper', 'silver']);
  if (unlocked(state, 'gold')) out.push(['silver', 'gold']);
  if (unlocked(state, 'platinum')) out.push(['gold', 'platinum']);
  return out;
}

/** How many of a metal make one of the next. */
export function ratio(state: GameState): number {
  return Math.max(1.5, TUNING.refineRatio * mult(state, 'ratio'));
}

/** How fast a step goes, as a share of copper into silver (pieces in per hour). */
export function stepSpeed(from: MetalId): number {
  const p = TUNING.refinePieces as Partial<Record<MetalId, number>>;
  return (p[from] ?? 0) / TUNING.refinePieces.copper;
}

/**
 * Refine `work` (copper pieces' worth of shaman time, see refinePieces), shared across the steps the shamans
 * know. A step with nothing to work passes its share to the others.
 */
export function refineStep(state: GameState, work: number): string[] {
  const steps = tiers(state);
  if (!(work > 0) || !steps.length) return [];
  const r = ratio(state);
  let left = work;
  // work the highest steps first so a share that can't be used flows down
  for (let i = steps.length - 1; i >= 0 && left > 1e-9; i--) {
    const [from, to] = steps[i];
    const share = left / (i + 1);
    const value = resourceDef(from).value!;
    const speed = stepSpeed(from);
    const used = Math.min(share * speed, state.res[from]);
    if (used <= 0) continue;
    state.res[from] -= used;
    state.res[to] += used / r;
    state.totalEarned += (used / r) * resourceDef(to).value! - used * value;
    left -= used / speed;
  }
  return [];
}


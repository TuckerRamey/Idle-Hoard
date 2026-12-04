// Eras, generations and ancestors. Every warren after the first belongs to an
// era and a generation. A warren descends from one before it and starts with
// the bloodline that warren passed down. Descending from an era's last
// generation starts a new era. Until the cracked hourglass is on the hoard,
// each warren descends from the last; after, from any past warren, or none.

import { inheritBloodline } from './forms';
import { agesEras } from './kogoat';
import type { GameState, LineEntry } from './state';
import { TUNING } from './tuning';

/** The era and generation of a warren descended from one at (era, gen). The first warren (era 0) starts era 1. */
export function childOf(era: number, gen: number): { era: number; gen: number } {
  if (era <= 0) return { era: 1, gen: 1 };
  if (gen < TUNING.legacy.generationsPerEra) return { era, gen: gen + 1 };
  return { era: era + 1, gen: 1 };
}

/** The furthest era any line has reached. */
export function furthestEra(state: GameState): number {
  return Math.max(state.legacy.era, ...state.legacy.line.map((e) => e.era ?? 0));
}

/** Past warrens the next one can descend from (needs the hourglass), newest first. */
export function pastAncestors(state: GameState): LineEntry[] {
  if (!state.legacy.hourglass) return [];
  return [...state.legacy.line].reverse();
}

/** "Era 2, generation 3", or "before the eras". */
export function eraName(era: number | undefined, gen: number | undefined): string {
  return era ? `Era ${era}, generation ${gen ?? 1}` : 'before the eras';
}

export interface NextLineage {
  era: number;
  gen: number;
  /** The run it descends from (0: none). */
  parent: number;
  bloodline: Record<string, number>;
  /** Led there by the Kogoat of Ages. */
  ages?: boolean;
}

/** Where the next warren sits: this warren's child, a past warren's child, or the start of a fresh line. */
export function nextLineage(state: GameState): NextLineage {
  const leg = state.legacy;
  // the Kogoat of Ages leads a fresh line, with no gifts, into an era a line has reached
  if (leg.agesEra && agesEras(state, furthestEra(state)).includes(leg.agesEra)) return { era: leg.agesEra, gen: 1, parent: 0, bloodline: {}, ages: true };
  const pick = leg.hourglass ? leg.ancestor : 0;
  if (pick === -1) return { era: 1, gen: 1, parent: 0, bloodline: {} };
  const past = pick > 0 ? leg.line.find((e) => e.run === pick) : undefined;
  if (past) return { ...childOf(past.era ?? 1, past.gen ?? 1), parent: past.run, bloodline: { ...(past.pass ?? past.blood ?? {}) } };
  return { ...childOf(leg.era, leg.gen), parent: leg.run, bloodline: inheritBloodline(state) };
}

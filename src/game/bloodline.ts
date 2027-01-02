// Eras, generations and ancestors. Every warren after the first belongs to an
// era and a generation. A warren descends from one before it and starts with
// the bloodline that warren passed down. Descending from an era's last
// generation starts a new era. Until the cracked hourglass is on the hoard,
// each warren descends from the last; after, from any past warren, or none.
// From era 2, two lines can be joined: the new warren descends from both.

import { inheritBloodline, isGift } from './forms';
import { clashes, isAdaptation } from './sites';
import { agesEras } from './kogoat';
import type { AgeId, GameState, LineEntry } from './state';
import { TUNING } from './tuning';
import { depthsOpen } from './depths';
import { wantsDragons } from './ages';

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
export function eraName(era: number | undefined, gen: number | undefined, site?: string, age?: AgeId): string {
  // a Depths warren holds its parent's place, so it shows no generation of its own
  if (era && site === 'depths') return `Era ${era}, the Depths`;
  if (era && age === 'dragons') return `Era ${era}, the Age of Dragons`;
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
  /** The second run it descends from, when two lines are joined. */
  parent2?: number;
  /** Joining: both lines' traits (higher rank where shared), before the slots are filled. */
  joined?: Record<string, number>;
  /** It settles in the Depths, holding its parent's era and generation. */
  deep?: boolean;
}

/** Can the next warren join two lines? Needs the hourglass and a line in the join era, and not the Kogoat of Ages or a fresh start. */
export function canJoin(state: GameState): boolean {
  const leg = state.legacy;
  return leg.hourglass && furthestEra(state) >= TUNING.legacy.joinFromEra && TUNING.legacy.joinAncestors >= 2 && leg.ancestor !== -1;
}

/** A warren that can be an ancestor: its era, generation and what it passes down. `run` is this warren's own number for this warren. */
interface Parent {
  run: number;
  era: number;
  gen: number;
  pass: Record<string, number>;
}

function parentOf(state: GameState, run: number): Parent | undefined {
  const leg = state.legacy;
  if (run === leg.run) return { run, era: leg.era, gen: leg.gen, pass: inheritBloodline(state) };
  const e = leg.line.find((x) => x.run === run);
  return e && { run, era: e.era ?? 1, gen: e.gen ?? 1, pass: { ...(e.pass ?? e.blood ?? {}) } };
}

/** Is warren a deeper than b (a later era, then a later generation)? */
const deeper = (a: Parent, b: Parent) => a.era > b.era || (a.era === b.era && a.gen > b.gen);

/** Two bloodlines joined: every trait of either, at the higher rank. */
export function joinBloodlines(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out = { ...a };
  for (const [k, r] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, r);
  return out;
}

/** Does a joined bloodline hold more than the slots of either kind, or a pair that can't share a line? Then the player picks. */
export function joinNeedsPick(joined: Record<string, number>): boolean {
  const ids = Object.keys(joined);
  return (
    ids.filter(isGift).length > TUNING.gifts.slots ||
    ids.filter(isAdaptation).length > TUNING.adaptations.slots ||
    ids.some((x) => clashes(joined, x))
  );
}

/**
 * Fill the slots from a joined bloodline: the picked traits first, in order
 * (or, with no pick, the highest ranks), each only while its kind has a free
 * slot and it doesn't clash with one already in.
 */
export function fillSlots(joined: Record<string, number>, pick: string[] | null): Record<string, number> {
  if (!joinNeedsPick(joined)) return { ...joined };
  const order = pick ? pick.filter((x) => x in joined) : Object.keys(joined).sort((a, b) => (joined[b] ?? 0) - (joined[a] ?? 0));
  const out: Record<string, number> = {};
  for (const id of order) {
    const kind = isGift(id) ? isGift : isAdaptation;
    const slots = isGift(id) ? TUNING.gifts.slots : TUNING.adaptations.slots;
    const rank = joined[id];
    if (rank === undefined || Object.keys(out).filter(kind).length >= slots || clashes(out, id)) continue;
    out[id] = rank;
  }
  return out;
}

/**
 * The next warren's era and generation below a parent. A warren in an age (the
 * Depths, the Age of Dragons) never moves them on: it takes its parent's place,
 * so a warren descended from it counts on from that parent as if it weren't there.
 */
function place(state: GameState, p: Parent): { era: number; gen: number; deep?: boolean } {
  if (wantsDragons(state)) return { era: p.era, gen: p.gen };
  if (state.legacy.nextSite === 'depths' && depthsOpen(state)) return { era: p.era, gen: p.gen, deep: true };
  return childOf(p.era, p.gen);
}

/** The next warren as it would be if its egg settled at `site` (the Depths keep the parent's place; anywhere else is one generation on). */
export function lineageFor(state: GameState, site: string): NextLineage {
  const was = state.legacy.nextSite;
  state.legacy.nextSite = site;
  try {
    return nextLineage(state);
  } finally {
    state.legacy.nextSite = was;
  }
}

/** Where the next warren sits: this warren's child, a past warren's child, or the start of a fresh line. */
export function nextLineage(state: GameState): NextLineage {
  const leg = state.legacy;
  // the Kogoat of Ages leads a fresh line, with no gifts, into an era a line has reached
  if (leg.agesEra && agesEras(state, furthestEra(state)).includes(leg.agesEra))
    return { era: leg.agesEra, gen: 1, parent: 0, bloodline: {}, ages: true };
  const pick = leg.hourglass ? leg.ancestor : 0;
  if (pick === -1) return { era: 1, gen: 1, parent: 0, bloodline: {} };
  const past = pick > 0 ? leg.line.find((e) => e.run === pick) : undefined;
  const a = parentOf(state, past ? past.run : leg.run)!;
  const b = canJoin(state) && leg.join && leg.join !== a.run ? parentOf(state, leg.join) : undefined;
  if (!b) return { ...place(state, a), parent: a.run, bloodline: a.pass };
  // joining two lines: one generation below the deeper, carrying both
  const d = deeper(b, a) ? b : a;
  const joined = joinBloodlines(a.pass, b.pass);
  const bloodline = fillSlots(joined, leg.joinKeep);
  return { ...place(state, d), parent: a.run, parent2: b.run, bloodline, joined };
}

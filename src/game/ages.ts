// The Age of Dragons (plans/age-of-dragons.md): the Kogoat of Ages leads the
// egg into a world full of dragons. They don't fight, they brag: four contests
// a season. The dragon raids to build up pride, and pride lets it call a moot
// (moots.ts). This file holds what the rest of the game asks about the age:
// whether we're in it, which season, pride, and the crowns kept for good.

import type { TargetDef } from './data';
import { kogoatOfAges } from './kogoat';
import { KINDS, type KindDef } from './kinds';
import { type Contest, CONTESTS, contestKey, lairsOf, rivalIn } from './rivals';
import { depthOf, type GameState } from './state';
import { TUNING } from './tuning';

const D = TUNING.dragons;

/** Is this warren in the Age of Dragons? */
export function inDragons(state: GameState): boolean {
  return state.legacy.age === 'dragons';
}

/** Is this warren in an age at all, rather than the world as it was? */
export function inAge(state: GameState): boolean {
  return inDragons(state) || depthOf(state) > 0;
}

/** Will the next egg go to the Age of Dragons? Only once the Kogoat of Ages can lead it there. */
export function wantsDragons(state: GameState): boolean {
  return state.legacy.nextAge === 'dragons' && kogoatOfAges(state);
}

// ---------- seasons and crowns ----------

/** Has a contest been won, by any warren? */
export function contestWon(state: GameState, season: number, contest: Contest): boolean {
  return state.legacy.dragons.won.includes(contestKey(season, contest));
}

/** Contests won in a season, out of four. */
export function wonIn(state: GameState, season: number): number {
  return CONTESTS.filter((c) => contestWon(state, season, c)).length;
}

/** The season a new warren plays: the first with a rival left to beat. */
export function seasonOpen(state: GameState): number {
  let s = 1;
  while (wonIn(state, s) === CONTESTS.length) s++;
  return s;
}

/** Seasons won outright. Each is a crown, and seasons are won in order. */
export function crowns(state: GameState): number {
  return state.legacy.dragons.won.length < CONTESTS.length ? 0 : seasonOpen(state) - 1;
}

/** A crowned dragon is easier to impress: the hoard it needs, × this. */
export function crownHoard(state: GameState): number {
  return D.crownHoard ** crowns(state);
}

/** ...and it grows faster, for no more meat. */
export function crownGrow(state: GameState): number {
  return D.crownGrow ** crowns(state);
}

/** Cesrium ×(1 + 0.25 × the season) for a run in this age. */
export function seasonPoints(state: GameState): number {
  return inDragons(state) ? 1 + D.pointsPerSeason * state.legacy.season : 1;
}

// ---------- rivals' lairs and pride ----------

/** The season's rival lairs, to raid. None outside the age. */
export function rivalLairs(state: GameState): TargetDef[] {
  return inDragons(state) ? lairsOf(state.legacy.season) : [];
}

/** Pride for beating a place (0 outside the age). Only the dragon's own raids count: it wasn't there for the others. */
export function prideFor(state: GameState, target: TargetDef): number {
  if (!inDragons(state)) return 0;
  return target.rival ? D.lairPride : (D.pride[target.id] ?? 0);
}

/** The dragon beat a place: pride goes up. Nothing but a moot uses it. Returns chronicle lines. */
export function addPride(state: GameState, target: TargetDef): string[] {
  const n = prideFor(state, target);
  if (!n) return [];
  state.moot.pride += n;
  return [`The dragon has told everyone about it twice. Pride +${n}, ${state.moot.pride} now.`];
}

// ---------- kinds ----------

/** Has a rival of this kind been beaten at a moot, by any warren? */
export function kindMet(state: GameState, id: string): boolean {
  return state.legacy.dragons.won.some((key) => {
    const [season, contest] = key.split(':');
    return rivalIn(Number(season), contest as Contest).kind === id;
  });
}

/** Can an egg in this warren hatch as this kind? Any met in the Age of Dragons, or bought anywhere else. */
export function canHatch(state: GameState, id: string): boolean {
  return kindMet(state, id) && (inDragons(state) || state.legacy.dragons.kinds.includes(id));
}

/** Kinds the next egg can hatch as. */
export function nextKinds(state: GameState, age = wantsDragons(state)): KindDef[] {
  return KINDS.filter((k) => kindMet(state, k.id) && (age || state.legacy.dragons.kinds.includes(k.id)));
}

// Grand works (plan 6b): huge projects for the whole kobold species. Near the
// end of a run a warren commits kobolds to its era's work. They leave the
// warren for good and eat 1.5× a kobold's greens from its stores until the
// send-off. Each era builds one work, picked by its first commit; one not
// picked is offered again in every later era. A work is finished once its era's
// warrens together reach its total, with enough of them at the minimum each,
// and works for every line from the next warren on.
//
// This file only reads state, so the economy can use it; committing (which
// needs the food picture) is in legacy.ts.

import type { GameState, WorkProgress } from './state';
import { TUNING } from './tuning';

export type WorkId = keyof typeof TUNING.works.needs;

export interface WorkDef {
  id: WorkId;
  name: string;
  /** The era it's first offered in. */
  era: number;
  /** What it does, for the box. */
  does: string;
  /** Provisions each committed kobold takes with it (the era-3 works). */
  provisions?: Partial<Record<'stone' | 'iron', number>>;
  /** The chronicle line when it's finished. */
  done: string;
}

export const WORKS: WorkDef[] = [
  {
    id: 'larder',
    name: 'The great larder',
    era: 1,
    does: `${Math.round((1 - TUNING.works.larderEat) * 100)}% greens saved for every kobold in the world.`,
    done: 'Somewhere far off, the great larder was finished. Every kobold in the world had a second breakfast, just in case.',
  },
  {
    id: 'tunnel',
    name: 'The long tunnel',
    era: 1,
    does: `Exploring ${Math.round((TUNING.works.tunnelExplore - 1) * 100)}% faster, every new warren starts with a discovery, and one more work-room slot.`,
    done: 'Somewhere far off, the long tunnel broke through. Nobody is sure what it broke through to. Kobolds have started using it anyway.',
  },
  {
    id: 'gate',
    name: 'The Deep gate',
    era: 3,
    does: `Opens the Depths: a warren whose line holds ${TUNING.depths.adaptations} adaptations at rank ${TUNING.depths.rank} or more, one of them Fire-hardened, can settle below. Each kobold takes ${TUNING.works.gateStone} stone down with it.`,
    provisions: { stone: TUNING.works.gateStone },
    done: 'Somewhere far below, the Deep gate swung open. Warm air came up out of it, and a smell nobody could name, and a sound like very large feet.',
  },
];

export function workDef(id: string): WorkDef | undefined {
  return WORKS.find((w) => w.id === id);
}

export function workNeeds(id: WorkId) {
  return TUNING.works.needs[id];
}

/** The work this warren's era is building, if its first commit has picked one. */
export function eraWork(state: GameState, era = state.legacy.era): WorkDef | undefined {
  if (era < 1) return undefined;
  return WORKS.find((w) => state.legacy.works[w.id]?.era === era);
}

/** Works this warren could commit to: its era's work, or (before one's picked) every work offered so far and not taken by an era. */
export function worksOffered(state: GameState): WorkDef[] {
  const era = state.legacy.era;
  if (era < 1) return [];
  const own = eraWork(state, era);
  if (own) return [own];
  return WORKS.filter((w) => w.era <= era && !state.legacy.works[w.id]);
}

export interface Progress {
  total: number;
  /** Warrens that committed at least the minimum. */
  atMin: number;
}

export function progressOf(w: WorkProgress | undefined, id: WorkId): Progress {
  const each = workNeeds(id).each;
  const shares = w?.shares ?? [];
  return { total: shares.reduce((a, x) => a + x.n, 0), atMin: shares.filter((x) => x.n >= each).length };
}

/** Is a work finished? */
export function workDone(state: GameState, id: WorkId): boolean {
  return (state.legacy.works[id]?.doneRun ?? 0) > 0;
}

/** Does a finished work work in this warren? From the warren after the one that finished it. */
export function workActive(state: GameState, id: WorkId): boolean {
  const r = state.legacy.works[id]?.doneRun ?? 0;
  return r > 0 && r < state.legacy.run;
}

/** Has any grand work been finished (key 3)? */
export function anyWorkDone(state: GameState): boolean {
  return Object.values(state.legacy.works).some((w) => w.doneRun > 0);
}

/** Greens the committed kobolds eat an hour, as a share of one kobold's: committed × upkeep. */
export function committedEaters(state: GameState): number {
  return state.legacy.committed * TUNING.works.upkeep;
}

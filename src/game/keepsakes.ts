// Keepsakes. Lineage points buy keepsake slots; at the send-off each slot lets
// one special oddity from this run's shelf come along to the next warren.
// Every time one comes along its level goes up by 1, and its perk with it. An
// oddity found again in a run it didn't come along to works at level 0.
// The Kogoat isn't a keepsake: it brings itself along (see kogoat.ts).

import { rank, pendingRank } from './heirlooms';
import type { GameState } from './state';
import { TUNING } from './tuning';

export type KeepsakeHook = 'raid' | 'arrivals' | 'dig' | 'explore' | 'danger' | 'greens';

export interface KeepsakeDef {
  id: string;
  /** Everything this much better at level 0, and this much more per level. */
  all: number;
  allPer: number;
  /** A second perk that grows with the level. */
  hook?: KeepsakeHook;
  per?: number;
  /** Levels below this don't count toward the hook (the singing stone only hums at level 1). */
  from?: number;
  /** For the shelf: what the level adds. */
  says: string;
}

export const KEEPSAKES: KeepsakeDef[] = [
  { id: 'wizard-hat', all: 0.02, allPer: 0.01, says: 'everything' },
  { id: 'statue-nose', all: 0.02, allPer: 0.01, says: 'everything' },
  { id: 'tiny-sword', all: 0.01, allPer: 0, hook: 'raid', per: 0.02, says: 'raid power' },
  { id: 'town-bell', all: 0.01, allPer: 0, hook: 'arrivals', per: 0.03, says: 'kobolds arriving' },
  { id: 'dwarf-helmet', all: 0.01, allPer: 0, hook: 'dig', per: 0.04, says: 'digging' },
  { id: 'raid-banners', all: 0, allPer: 0, hook: 'raid', per: 0.02, says: 'raid power' },
  { id: 'map-scraps', all: 0, allPer: 0, hook: 'explore', per: 0.04, says: 'exploring' },
  { id: 'glow-worm-jar', all: 0, allPer: 0, hook: 'danger', per: -0.04, says: 'discovery danger' },
  { id: 'singing-stone', all: 0, allPer: 0, hook: 'greens', per: 0.02, from: 1, says: 'greens' },
];

export function keepsakeDef(id: string): KeepsakeDef | undefined {
  return KEEPSAKES.find((k) => k.id === id);
}

/** Its level this run: how many times it has come along, if it came along to this warren; 0 if it was found again here. */
export function keepsakeLevel(state: GameState, id: string): number {
  const k = state.legacy.keepsakes;
  return k.came.includes(id) ? (k.levels[id] ?? 0) : 0;
}

/** Its level ever, for the shelf. */
export function keepsakeLevelEver(state: GameState, id: string): number {
  return state.legacy.keepsakes.levels[id] ?? 0;
}

/** Everything better from the keepsakes on the shelf. */
export function keepsakeAll(state: GameState): number {
  let m = 1;
  for (const k of KEEPSAKES) if (state.oddities[k.id]) m *= 1 + k.all + k.allPer * keepsakeLevel(state, k.id);
  return m;
}

/** A hook's multiplier from the keepsakes on the shelf (danger comes out below 1). */
export function keepsakeMult(state: GameState, hook: KeepsakeHook): number {
  let m = 1;
  for (const k of KEEPSAKES) {
    if (k.hook !== hook || !state.oddities[k.id]) continue;
    const lv = Math.max(0, keepsakeLevel(state, k.id) - (k.from ?? 0));
    m *= Math.max(0, 1 + (k.per ?? 0) * lv);
  }
  return m;
}

/** Slots for the next warren: ranks in effect plus those bought this run. */
export function keepsakeSlots(state: GameState): number {
  return rank(state, 'keepsake') + pendingRank(state, 'keepsake');
}

/** Special oddities on this run's shelf that could be packed. */
export function packable(state: GameState): KeepsakeDef[] {
  return KEEPSAKES.filter((k) => state.oddities[k.id]);
}

/** Pick or unpick an oddity to come along. Returns false if there's no slot left. */
export function togglePack(state: GameState, id: string): boolean {
  const k = state.legacy.keepsakes;
  if (k.packed.includes(id)) {
    k.packed = k.packed.filter((x) => x !== id);
    return true;
  }
  if (!state.oddities[id] || !keepsakeDef(id) || k.packed.length >= keepsakeSlots(state)) return false;
  k.packed.push(id);
  return true;
}

/** The keepsakes for the next warren: what comes along, and the levels after. */
export function packForNextRun(state: GameState): { came: string[]; levels: Record<string, number> } {
  const k = state.legacy.keepsakes;
  const came = k.packed.filter((id) => state.oddities[id] && keepsakeDef(id)).slice(0, keepsakeSlots(state));
  const levels = { ...k.levels };
  for (const id of came) levels[id] = Math.min(TUNING.keepsakes.maxLevel, (levels[id] ?? 0) + 1);
  return { came, levels };
}

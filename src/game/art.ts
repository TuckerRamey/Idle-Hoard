// Hoard pieces (plans/crafting.md 2d): what idle makers make to pass the time.
// They sit on the hoard for the run, each taking a gem's room, and can't be
// refined, spent or eaten. What they're worth is worked out from the counts
// here; when and how they're made is the workshop's (craft.ts).

import { METALS, type MetalId, resourceDef } from './data';
import type { GameState } from './state';
import { TUNING } from './tuning';

const A = TUNING.craft.art;

/** The kinds the makers take turns at, in order. */
export const ART_KINDS = ['portrait', 'idol', 'chalice', 'metal'] as const;
export type ArtKind = (typeof ART_KINDS)[number];

/** What's counted: the plain kinds, and metal pieces by the metal in them. */
export const ART_IDS = ['portrait', 'idol', 'chalice', ...METALS] as const;
export type ArtId = (typeof ART_IDS)[number];

export const ART_NAMES: Record<ArtId, string> = {
  portrait: 'kobold portrait',
  idol: 'stone idol',
  chalice: 'iron chalice',
  copper: 'copper goblet',
  silver: 'silver necklace',
  gold: 'gold crown',
  platinum: 'platinum chalice',
};

export function isMetal(id: ArtId): id is MetalId {
  return (METALS as readonly string[]).includes(id);
}

export function artKind(id: ArtId): ArtKind {
  return isMetal(id) ? 'metal' : id;
}

/** What one piece is worth on the hoard, before shine. */
export function artWorth(id: ArtId): number {
  return A.worth[artKind(id)];
}

/** What one piece uses up. */
export function artCost(id: ArtId): Partial<Record<'wood' | 'stone' | 'iron' | MetalId, number>> {
  return isMetal(id) ? { [id]: A.metalWorth / resourceDef(id).value! } : A.cost[id];
}

/** How many pieces are on the hoard. */
export function artCount(state: GameState): number {
  return ART_IDS.reduce((n, id) => n + state.craft.art.made[id], 0);
}

/** What they're all worth, before shine. */
export function artTotal(state: GameState): number {
  return ART_IDS.reduce((n, id) => n + state.craft.art.made[id] * artWorth(id), 0);
}

/** Worth of the hoard metal shut away in them. */
export function artMetal(state: GameState): number {
  return METALS.reduce((n, m) => n + state.craft.art.made[m] * A.metalWorth, 0);
}

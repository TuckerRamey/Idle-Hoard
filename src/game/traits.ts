// Kobold traits (plans/shop-and-depths.md, part B3). Every kobold in every
// warren and age has four traits, grown with cesrium in the direction the
// player picks. Each layer of the Depths finished for the first time ever
// opens one more level to buy. Bought levels take effect from the next
// warren, like the Chieftain's boosts.

import type { GameState, TraitId } from './state';
import { TUNING } from './tuning';

const T = TUNING.traits;

export const TRAITS: { id: TraitId; name: string; text: string }[] = [
  { id: 'scales', name: 'Scales', text: `Deaths in raids and at discoveries ×${T.scalesDeaths} a level.` },
  {
    id: 'eyes',
    name: 'Eyes',
    text: `Explorers find things +${Math.round(T.eyesExplore * 100)}% and light needed ×${T.eyesLight} a level.`,
  },
  { id: 'claws', name: 'Claws', text: `Kobold might ×${T.clawsMight} and digging +${Math.round(T.clawsDig * 100)}% a level.` },
  { id: 'backs', name: 'Strong backs', text: `Each kobold carries +${Math.round(T.backsCarry * 100)}% home from raids a level.` },
];

/** Levels in effect for this warren. */
export function traitLevel(state: GameState, id: TraitId): number {
  return state.legacy.traitsNow[id] ?? 0;
}

/** Levels bought, all traits together (in effect from the next warren). */
export function traitsBought(state: GameState): number {
  return Object.values(state.legacy.traits).reduce((a, b) => a + (b ?? 0), 0);
}

/** Levels open to buy: one for each layer finished for the first time ever. */
export function traitsOpen(state: GameState): number {
  return Math.max(0, state.legacy.relics.length - traitsBought(state));
}

/** Cesrium for the next level: price × rise for each level already paid for. Old saves' free levels cost nothing. */
export function traitPrice(state: GameState): number {
  const n = traitsBought(state);
  if (n < state.legacy.traitGift) return 0;
  return Math.round(T.price * T.rise ** (n - state.legacy.traitGift));
}

/** Deaths and light needed can't be cut by more than this share in all. */
function capped(m: number): number {
  return Math.max(1 - T.cap, m);
}

/** A death multiplier (raid losses, discovery danger) with scales, capped. */
export function cutDeaths(state: GameState, m: number): number {
  return capped(m * T.scalesDeaths ** traitLevel(state, 'scales'));
}

/** Light needed multiplier with eyes, capped. */
export function cutLight(state: GameState, m: number): number {
  return capped(m * T.eyesLight ** traitLevel(state, 'eyes'));
}

export function eyesExplore(state: GameState): number {
  return 1 + T.eyesExplore * traitLevel(state, 'eyes');
}

export function clawsMight(state: GameState): number {
  return T.clawsMight ** traitLevel(state, 'claws');
}

export function clawsDig(state: GameState): number {
  return 1 + T.clawsDig * traitLevel(state, 'claws');
}

export function backsCarry(state: GameState): number {
  return 1 + T.backsCarry * traitLevel(state, 'backs');
}

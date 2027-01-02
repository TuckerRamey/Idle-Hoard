import { TARGETS } from '../src/game/data';
import { foundersNeeded, layerSource } from '../src/game/depths';
import { type GameState, type Gear, newGame, noGear } from '../src/game/state';

export const T0 = 1_700_000_000_000;
export const H = 3_600_000;

/** A new game with a Chief, ready to run. */
export function game(): GameState {
  const s = newGame(T0);
  s.chief = { name: 'Snik', since: T0, perks: [], offer: [] };
  s.seed = 42;
  s.newcomer = 'idle';
  // every surface place known, so raid tests can go anywhere (tests/places-found.test.ts covers finding them)
  s.legacy.found = TARGETS.map((t) => t.id);
  return s;
}

/** Hatch the dragon at a size, with enough copper for the hoard it wants. */
export function hatched(s: GameState, size = 10): GameState {
  s.dragon.hatched = true;
  s.dragon.hatchedAt = s.lastTick;
  s.dragon.size = size;
  return s;
}

/** Sets of war gear, with none of any grade not named. */
export function gear(some: Partial<Gear> = {}): Gear {
  return { ...noGear(), ...some };
}

/** Finish this Depths layer: the stair found, the source beaten, the founding band set aside. */
export function finishLayer(s: GameState): GameState {
  s.legacy.stairFound = true;
  const src = layerSource(s);
  if (src) s.legacy.beaten.push(src.id);
  s.legacy.founders = foundersNeeded(s);
  return s;
}

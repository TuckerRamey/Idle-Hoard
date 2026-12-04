import { newGame, type GameState } from '../src/game/state';

export const T0 = 1_700_000_000_000;
export const H = 3_600_000;

/** A new game with a Chief, ready to run. */
export function game(): GameState {
  const s = newGame(T0);
  s.chief = { name: 'Snik', since: T0, perks: [], offer: [] };
  s.seed = 42;
  s.newcomer = 'idle';
  return s;
}

/** Hatch the dragon at a size, with enough copper for the hoard it wants. */
export function hatched(s: GameState, size = 10): GameState {
  s.dragon.hatched = true;
  s.dragon.hatchedAt = s.lastTick;
  s.dragon.size = size;
  return s;
}

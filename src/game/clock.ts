// The game's clock. Normally it's the real clock; the debug speed-up and skip
// buttons move it ahead, so everything timed by a timestamp (raids, rests,
// elders' perks, the chronicle) keeps pace with what the game has worked through.

import type { GameState } from './state';

export function gameNow(state: GameState): number {
  return Date.now() + state.settings.skew;
}

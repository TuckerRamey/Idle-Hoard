// Kobold eggs brought home from the buried city. One hatches at once if there's
// a bed for it. The rest are kept warm in the den, up to a share of its beds,
// and hatch as beds come free. Without this, eggs, noise and deep raids fed
// each other until the warren held more kobolds than the game could count.

import { beds } from './economy';
import { population } from './rooms';
import type { GameState } from './state';
import { TUNING } from './tuning';

/** Beds nobody sleeps in (0 in a warren over its beds). */
function freeBeds(state: GameState): number {
  return Math.max(0, beds(state) - population(state));
}

/** Eggs the den can keep warm while they wait for a bed. */
export function eggCap(state: GameState): number {
  return Math.floor(beds(state) * TUNING.depths.eggsPerBed);
}

/** How many more eggs are worth carrying home: ones that would hatch now, and ones there's room to keep. */
export function eggRoom(state: GameState): number {
  const waiting = state.eggs;
  // eggs already waiting have first call on a free bed
  const hatch = Math.max(0, freeBeds(state) - waiting);
  return hatch + Math.max(0, eggCap(state) - Math.max(0, waiting - freeBeds(state)));
}

/** Eggs come home: `n` of them, no more than eggRoom. Says how many hatched and how many wait. */
export function bringEggs(state: GameState, n: number): { hatched: number; kept: number } {
  const hatched = Math.min(n, Math.max(0, freeBeds(state) - state.eggs));
  state.idle += hatched;
  state.eggs += n - hatched;
  return { hatched, kept: n - hatched };
}

/** Hatch waiting eggs into beds that have come free. Returns how many hatched. */
export function hatchWaiting(state: GameState): number {
  if (state.eggs <= 0) return 0;
  const n = Math.min(state.eggs, freeBeds(state));
  state.eggs -= n;
  state.idle += n;
  return n;
}

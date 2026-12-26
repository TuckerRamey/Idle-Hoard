import type { GameState } from '../src/game/state';
import type { Ctx } from './types';

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

export const dayOf = (c: Ctx) => (c.now - c.start) / DAY_MS;

export function note(c: Ctx, text: string) {
  if (!c.trying) c.diary.push({ day: Math.round(dayOf(c) * 10) / 10, text });
}

/** A copy of a warren to try something out on. Its dice are different, so it can't show the real one's luck. */
export function copyOf(s: GameState, salt: number): GameState {
  const c = structuredClone(s);
  c.seed = (Math.imul(s.seed ^ 0x5bd1e995, 0x2545f491) + salt * 7919) | 0 || 1;
  return c;
}

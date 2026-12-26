// The paths, and the ways of choosing between them. To add an age: write its
// file, put it in PATHS, and say in pathOf how to tell a warren is on it.

import type { GameState } from '../../src/game/state';
import type { Path } from '../types';
import { cataclysm } from './cataclysm';
import { dragons } from './dragons';

export const PATHS: Path[] = [cataclysm, dragons];

export function pathById(id: string): Path {
  return PATHS.find((p) => p.id === id) ?? cataclysm;
}

/** The path a warren is on. */
export function pathOf(_s: GameState): Path {
  return cataclysm;
}

/** A way of choosing the next warren's path. */
export interface Plan {
  id: string;
  name: string;
  next(s: GameState, done: { path: string; end: string }[]): Path;
}

export const PLANS: Plan[] = [{ id: 'cataclysm', name: 'Eras only', next: () => cataclysm }];

export function planById(id: string): Plan {
  const p = PLANS.find((x) => x.id === id);
  if (!p) throw new Error(`No plan called ${id}. There is ${PLANS.map((x) => x.id).join(', ')}.`);
  return p;
}

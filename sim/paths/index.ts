// The paths, and the ways of choosing between them. To add an age: write its
// file, put it in PATHS, and say in pathOf how to tell a warren is on it.

import type { GameState } from '../../src/game/state';
import type { Path } from '../types';
import { cataclysm } from './cataclysm';
import { depths } from './depths';
import { dragons } from './dragons';

export const PATHS: Path[] = [cataclysm, depths, dragons];

export function pathById(id: string): Path {
  return PATHS.find((p) => p.id === id) ?? cataclysm;
}

/** The path a warren is on. */
export function pathOf(s: GameState): Path {
  return s.legacy.site === 'depths' ? depths : cataclysm;
}

/** What a plan can look back on: each finished warren's path, how far that path had got, and its dragon. */
export interface Past {
  path: string;
  step: number;
  size: number;
}

/** A way of choosing the next warren's path. None of them says which paths there are: they pick from the ones that are open. */
export interface Plan {
  id: string;
  name: string;
  next(s: GameState, done: Past[]): Path;
}

const openTo = (s: GameState) => PATHS.filter((p) => p.open(s));

/** Has a path stopped getting anywhere: nothing new in its last three warrens, neither further along nor a bigger dragon? */
function stuck(id: string, done: Past[]): boolean {
  const mine = done.filter((d) => d.path === id);
  if (mine.length < 4) return false;
  const old = mine.slice(0, -3);
  const best = (f: (d: Past) => number) => Math.max(...mine.slice(-3).map(f)) > Math.max(...old.map(f));
  return !best((d) => d.step) && !best((d) => d.size);
}

/** Stay on one path from the moment it opens. */
const only = (path: Path): Plan => ({
  id: path.id,
  name: `Only ${path.name.replace(/^The/, 'the')}`,
  next: (s) => (path.open(s) ? path : cataclysm),
});

export const PLANS: Plan[] = [
  ...PATHS.map(only),
  {
    id: 'turns',
    name: 'Taking turns',
    next(s, done) {
      // whichever open path was played longest ago
      const last = (p: Path) => done.map((d) => d.path).lastIndexOf(p.id);
      return openTo(s).sort((a, b) => last(a) - last(b))[0] ?? cataclysm;
    },
  },
  {
    id: 'stuck',
    name: 'Switching when stuck',
    next(s, done) {
      const open = openTo(s);
      const now = done[done.length - 1]?.path;
      const here = open.find((p) => p.id === now);
      // a path never played yet goes first, then the one it's on until that stops getting anywhere
      const fresh = open.find((p) => !done.some((d) => d.path === p.id));
      if (fresh) return fresh;
      if (here && !stuck(here.id, done)) return here;
      return open.find((p) => p !== here) ?? here ?? cataclysm;
    },
  },
];

export function planById(id: string): Plan {
  const p = PLANS.find((x) => x.id === id);
  if (!p) throw new Error(`No plan called ${id}. There is ${PLANS.map((x) => x.id).join(', ')}.`);
  return p;
}

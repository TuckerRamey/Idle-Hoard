// One job for one process: a line of warrens played one way with one seed, or
// some of T's past warrens played again. The changed tuning numbers are put in
// before any other part of the game loads, since some parts read them once.

import { TUNING } from '../src/game/tuning';
import { setStep } from './clock';
import type { JobOut } from './play';

export interface Job {
  id: number;
  kind: 'line' | 'replay';
  style: string;
  plan: string;
  seed: number;
  runs: number;
  /** 0: end each run when the dragon has nearly stopped growing. */
  days: number;
  maxDays: number;
  /** Seconds in one step of the rules (0: the game's own 30). */
  step: number;
  /** Tuning numbers to change, by path ("raids.defenseGrowth"). */
  set: Record<string, unknown>;
  /** An exported save to start from (or, for a replay, to read the past warrens of). */
  save?: string;
  /** With a save: end its warren and start the next one at this depth, gate or no gate. */
  depth?: number;
}

/** Change a tuning number for this process only. */
export function setTuning(path: string, value: unknown) {
  const keys = path.split('.');
  const last = keys.pop()!;
  let at = TUNING as unknown as Record<string, unknown>;
  for (const k of keys) {
    const next = at[k];
    if (typeof next !== 'object' || next === null) throw new Error(`There is no tuning number called ${path}.`);
    at = next as Record<string, unknown>;
  }
  if (!(last in at)) throw new Error(`There is no tuning number called ${path}.`);
  if (typeof at[last] !== typeof value) throw new Error(`${path} is a ${typeof at[last]}, not a ${typeof value}.`);
  at[last] = value;
}

export async function runJob(job: Job, post: (m: JobOut) => void): Promise<void> {
  for (const [k, v] of Object.entries(job.set)) setTuning(k, v);
  setStep(job.step || undefined);
  const { play } = await import('./play');
  play(job, post);
}

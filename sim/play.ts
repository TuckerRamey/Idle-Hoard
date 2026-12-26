// What a job does once the tuning numbers are in place (see job.ts).

import { exportSave, importSave } from '../src/game/save';
import type { Job } from './job';
import { playLine, makeCtx, type RunResult } from './line';
import { pathOf, planById } from './paths';
import { startOf } from './replay';
import { styleOf } from './styles';
import { playWarren } from './warren';

/** One of T's warrens, and how the sim did with the same start and days. */
export interface Replayed {
  run: number;
  site: string;
  days: number;
  size: number;
  simSize: number;
}

export type JobOut =
  | { id: number; kind: 'start'; run: number; save: string }
  | { id: number; kind: 'run'; result: RunResult }
  | { id: number; kind: 'replayed'; result: Replayed }
  | { id: number; kind: 'done' };

export function play(job: Job, post: (m: JobOut) => void) {
  const style = styleOf(job.style);
  if (job.kind === 'replay') {
    const save = importSave(job.save!, Date.now());
    for (const e of save.legacy.line) {
      if (!(e.days >= 0.5)) continue;
      const s = startOf(save, e.run, job.seed);
      const c = makeCtx(s, { style, path: pathOf(s), now: s.lastTick });
      const w = playWarren(c, { fixedDays: e.days, maxDays: e.days });
      post({
        id: job.id,
        kind: 'replayed',
        result: { run: e.run, site: e.site ?? 'old-cave', days: e.days, size: e.size, simSize: Math.round(w.size) },
      });
    }
  } else {
    const from = job.save ? importSave(job.save, Date.now()) : undefined;
    // the same save with another seed is another roll of the dice
    if (from) from.seed = job.seed;
    playLine({
      runs: job.runs,
      style,
      seed: job.seed,
      rule: { fixedDays: job.days, maxDays: job.maxDays },
      plan: planById(job.plan),
      ...(from ? { from } : {}),
      onStart: (s) => post({ id: job.id, kind: 'start', run: s.legacy.run, save: exportSave(s, s.lastTick) }),
      onRun: (result) => post({ id: job.id, kind: 'run', result }),
    });
  }
  post({ id: job.id, kind: 'done' });
}

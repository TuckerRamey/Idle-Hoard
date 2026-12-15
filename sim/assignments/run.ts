// Play each split from the same start (same seed, same clock) for the same
// stretch of game time, with the game's own advanceTo doing the time passing,
// and record what happened.

import { DRAGON_LOOKS, type ResourceId, RESOURCES } from '../../src/game/data';
import { beds, foundWarren, hoardValue } from '../../src/game/economy';
import { population } from '../../src/game/rooms';
import { newGame, type GameState } from '../../src/game/state';
import { advanceTo } from '../../src/game/tick';
import { JOBS, type Job, type Settings, type SimConfig, type Split } from './config';
import { checkIn, jobCounts } from './player';

/** A fixed start time, so every split and every run starts on the same clock. */
export const START = Date.UTC(2026, 0, 1);
const HOUR_MS = 3_600_000;

export type JobOrIdle = Job | 'idle';

export interface Sample {
  hour: number;
  kobolds: number;
  beds: number;
  dragon: number;
  worth: number;
  research: number;
  died: number;
  res: Record<ResourceId, number>;
  jobs: Record<JobOrIdle, number>;
}

export interface Milestone {
  id: string;
  label: string;
  /** Game hour it was first reached, or null if it never was. */
  hour: number | null;
}

export interface SplitResult {
  split: Split;
  samples: Sample[];
  milestones: Milestone[];
  /** Kobold-hours spent on each job over the run. */
  jobHours: Record<JobOrIdle, number>;
  /** Kobold-hours of kobolds that had nowhere their split wanted them. */
  overflowHours: number;
  /** Hours the greens ran short and everyone slowed down. */
  hungryHours: number;
  /** Hours the den was full, so nobody new could come. */
  bedsFullHours: number;
  /** Hours the dragon couldn't grow because the lair was full. */
  lairFullHours: number;
  raidsSent: number;
  raidWins: number;
  final: Sample;
}

export interface SimResult {
  settings: Settings;
  results: SplitResult[];
  /** Game version and when the report was made, filled in by the caller. */
  meta: { version: string; made: string };
}

interface MilestoneCheck {
  id: string;
  label: string;
  reached: (s: GameState) => boolean;
}

/** What counts as a milestone, from the game's own data where it has it. */
function milestoneChecks(): MilestoneCheck[] {
  const wins = (s: GameState) => Object.values(s.dragon.wins).reduce((n, x) => n + x, 0);
  const out: MilestoneCheck[] = [
    { id: 'hatch', label: 'Egg hatched', reached: (s) => s.dragon.hatched },
    { id: 'research-open', label: 'Research opened', reached: (s) => s.research.done.length > 0 },
    { id: 'first-project', label: 'First project researched', reached: (s) => s.research.done.length > 1 },
    { id: 'first-find', label: 'First discovery', reached: (s) => s.explore.found > 0 },
    { id: 'first-raid', label: 'First raid sent', reached: (s) => !!s.dragon.raid || Object.keys(s.dragon.raided).length > 0 },
    { id: 'first-win', label: 'First raid won', reached: (s) => wins(s) > 0 },
  ];
  for (const look of DRAGON_LOOKS.slice(1))
    out.push({ id: `dragon-${look.from}`, label: `${look.name} (${look.from} paces)`, reached: (s) => s.dragon.size >= look.from });
  for (const n of [50, 100, 250, 500, 1000])
    out.push({ id: `kobolds-${n}`, label: `${n.toLocaleString('en-US')} kobolds`, reached: (s) => population(s) >= n });
  for (const n of [1_000, 10_000, 100_000, 1_000_000, 10_000_000])
    out.push({ id: `worth-${n}`, label: `Hoard worth ${n.toLocaleString('en-US')}`, reached: (s) => hoardValue(s) >= n });
  return out;
}

function emptyJobs(): Record<JobOrIdle, number> {
  const out = { idle: 0 } as Record<JobOrIdle, number>;
  for (const j of JOBS) out[j] = 0;
  return out;
}

function sample(s: GameState, hour: number): Sample {
  const res = {} as Record<ResourceId, number>;
  for (const r of RESOURCES) res[r.id] = Math.round(s.res[r.id]);
  return {
    hour,
    kobolds: population(s),
    beds: beds(s),
    dragon: Math.round(s.dragon.size * 10) / 10,
    worth: Math.round(hoardValue(s)),
    research: s.research.done.length,
    died: s.losses.died,
    res,
    jobs: jobCounts(s),
  };
}

/** How often to keep a sample: about 240 points a run, on whole hours. */
export function sampleEvery(days: number): number {
  return Math.max(1, Math.ceil((days * 24) / 240));
}

/** Play one split. */
export function runSplit(split: Split, settings: Settings): SplitResult {
  const s = newGame(START);
  s.seed = settings.seed;
  s.lastTick = START;
  foundWarren(s, { name: 'Snik' });
  s.newcomer = split.mode === 'game' ? 'auto' : 'idle';

  const checks = milestoneChecks();
  const reached = new Map<string, number>();
  const every = settings.everyMinutes * 60_000;
  const end = START + settings.days * 24 * HOUR_MS;
  const keepEvery = sampleEvery(settings.days);
  const out: SplitResult = {
    split,
    samples: [],
    milestones: [],
    jobHours: emptyJobs(),
    overflowHours: 0,
    hungryHours: 0,
    bedsFullHours: 0,
    lairFullHours: 0,
    raidsSent: 0,
    raidWins: 0,
    final: sample(s, 0),
  };
  const note = (hour: number) => {
    for (const c of checks) if (!reached.has(c.id) && c.reached(s)) reached.set(c.id, hour);
  };

  let now = START;
  let { overflow } = checkIn(s, split, settings, now);
  out.samples.push(sample(s, 0));
  while (now < end) {
    const step = Math.min(every, end - now);
    const hours = step / HOUR_MS;
    // what the warren looked like over this stretch: as the player left it
    const jobs = jobCounts(s);
    for (const j of Object.keys(jobs) as JobOrIdle[]) out.jobHours[j] += jobs[j] * hours;
    out.overflowHours += overflow * hours;
    if (beds(s) - population(s) <= 0) out.bedsFullHours += hours;
    if (s.dragon.why === 'lair') out.lairFullHours += hours;

    now += step;
    const r = advanceTo(s, now);
    if (r.hungry < 0.999) out.hungryHours += hours;
    const hour = (now - START) / HOUR_MS;
    note(hour);
    const c = checkIn(s, split, settings, now);
    overflow = c.overflow;
    if (c.raided) out.raidsSent++;
    // a raid sent at this check-in counts from now
    note(hour);
    if (Math.abs(hour / keepEvery - Math.round(hour / keepEvery)) < 1e-9 || now >= end) out.samples.push(sample(s, hour));
  }
  out.milestones = checks.map((c) => ({ id: c.id, label: c.label, hour: reached.get(c.id) ?? null }));
  out.raidWins = Object.values(s.dragon.wins).reduce((n, x) => n + x, 0);
  out.final = out.samples[out.samples.length - 1]!;
  return out;
}

/** Play every split in the config. `progress` hears about each as it finishes. */
export function runAll(config: SimConfig, meta: SimResult['meta'], progress?: (r: SplitResult, i: number) => void): SimResult {
  const results = config.splits.map((split, i) => {
    const r = runSplit(split, config.settings);
    progress?.(r, i);
    return r;
  });
  return { settings: config.settings, results, meta };
}

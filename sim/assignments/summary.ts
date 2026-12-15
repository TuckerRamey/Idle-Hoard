// The plain-words part of the report: which split did best, and why, read
// straight off the numbers.

import { roomDef } from '../../src/game/data';
import { isRoomJob, JOBS, type Job } from './config';
import type { JobOrIdle, SimResult, SplitResult } from './run';

/** What a job is called in the report: the room's own name from the game, or a word for the rest. */
export function jobLabel(job: JobOrIdle): string {
  if (job === 'idle') return 'Idle at home';
  if (isRoomJob(job)) return roomDef(job)?.name ?? job;
  return { mining: 'Discoveries (mining)', digging: 'Digging the den and lair', raiding: 'Away raiding' }[job];
}

/** A job inside a sentence: "the laboratory", "mining discoveries". */
export function jobPhrase(job: JobOrIdle): string {
  if (job !== 'idle' && isRoomJob(job)) return `the ${(roomDef(job)?.name ?? job).toLowerCase()}`;
  return { idle: 'waiting at home', mining: 'mining discoveries', digging: 'digging the den and lair', raiding: 'raiding' }[job];
}

/** Share of all kobold-hours each job took, 0 to 1. */
export function jobShares(r: SplitResult): Record<JobOrIdle, number> {
  const total = Object.values(r.jobHours).reduce((n, x) => n + x, 0);
  const out = {} as Record<JobOrIdle, number>;
  for (const j of Object.keys(r.jobHours) as JobOrIdle[]) out[j] = total > 0 ? r.jobHours[j] / total : 0;
  return out;
}

/** Splits best first: by hoard worth at the end, then dragon size, then kobolds. */
export function ranked(results: SplitResult[]): SplitResult[] {
  return [...results].sort((a, b) => b.final.worth - a.final.worth || b.final.dragon - a.final.dragon || b.final.kobolds - a.final.kobolds);
}

/** "3d 5h", "5h 30m": a game hour as a time into the run. */
export function formatHour(h: number | null): string {
  if (h === null) return 'not reached';
  const mins = Math.round(h * 60);
  const d = Math.floor(mins / 1440);
  const hh = Math.floor((mins % 1440) / 60);
  const mm = mins % 60;
  if (d > 0) return `${d}d ${hh}h`;
  return mm ? `${hh}h ${mm}m` : `${hh}h`;
}

/** 12,718,912 as "12.7M", 23,506 as "23.5k". */
export function compact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(a >= 1e5 ? 0 : 1)}k`;
  return Math.round(n).toLocaleString('en-US');
}

function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

/** The summary, as a few short paragraphs of plain text. */
export function summarize(sim: SimResult): string[] {
  const order = ranked(sim.results);
  const best = order[0]!;
  const out: string[] = [];
  if (order.length === 1) {
    out.push(
      `${best.split.name} ended with a hoard worth ${compact(best.final.worth)}, ${best.final.kobolds} kobolds and a ${best.final.dragon}-pace dragon.`,
    );
    return out;
  }
  const second = order[1]!;
  const lead =
    second.final.worth > 0 ? ` That's ${(best.final.worth / second.final.worth).toFixed(1)}× ${second.split.name} in second place.` : '';
  out.push(`${best.split.name} did best, with a hoard worth ${compact(best.final.worth)} after ${sim.settings.days} days.${lead}`);

  const why: string[] = [];
  const others = sim.results.filter((r) => r !== best);
  const top = (f: (r: SplitResult) => number) => sim.results.every((r) => f(best) >= f(r));
  if (top((r) => r.final.kobolds)) why.push(`it grew the most kobolds (${best.final.kobolds})`);
  if (top((r) => r.raidWins) && best.raidWins > 0) why.push(`it won the most raids (${best.raidWins})`);
  if (top((r) => r.final.research)) why.push(`it researched the most (${best.final.research} projects)`);
  if (top((r) => r.final.dragon)) why.push(`it raised the biggest dragon (${best.final.dragon} paces)`);
  const lean = biggestLean(best, others);
  if (lean)
    why.push(
      `it put ${pct(lean.share)} of its kobold-hours into ${jobPhrase(lean.job)}, against ${pct(lean.others)} for the rest on average`,
    );
  if (why.length) out.push(`Why: ${joinAnd(why)}.`);

  const worst = order[order.length - 1]!;
  const problem = bottleneck(worst, sim);
  out.push(`${worst.split.name} came last (${compact(worst.final.worth)}).${problem ? ` ${problem}` : ''}`);

  const fastest = (id: string, what: string) => {
    const hits = sim.results.filter((r) => hourOf(r, id) !== null).sort((a, b) => hourOf(a, id)! - hourOf(b, id)!);
    const first = hits[0];
    return first ? `${what}: ${first.split.name} (${formatHour(hourOf(first, id))})` : null;
  };
  const firsts = [fastest('first-win', 'First raid won'), fastest('dragon-200', 'Adult dragon')].filter((x): x is string => !!x);
  if (firsts.length) out.push(`Fastest: ${firsts.join('; ')}.`);
  out.push(
    `This is one run per split from seed ${sim.settings.seed}. The game rolls dice as it goes (finds, mishaps, raids), so close results can swap places on another seed. Try a few seeds before trusting a small gap.`,
  );
  return out;
}

function hourOf(r: SplitResult, id: string): number | null {
  return r.milestones.find((m) => m.id === id)?.hour ?? null;
}

/** The job this split leaned on most compared with the others. */
function biggestLean(r: SplitResult, others: SplitResult[]): { job: Job; share: number; others: number } | null {
  const mine = jobShares(r);
  const theirs = others.map(jobShares);
  let best: { job: Job; share: number; others: number } | null = null;
  for (const job of JOBS) {
    const avg = theirs.reduce((n, s) => n + s[job], 0) / Math.max(1, theirs.length);
    if (mine[job] - avg > 0.05 && (!best || mine[job] - avg > best.share - best.others)) best = { job, share: mine[job], others: avg };
  }
  return best;
}

/** The thing most likely to have held a split back, in a sentence, or ''. */
function bottleneck(r: SplitResult, sim: SimResult): string {
  const hours = sim.settings.days * 24;
  if (r.bedsFullHours > hours * 0.1)
    return `The den was full for ${Math.round(r.bedsFullHours)} of ${hours} hours, so no newcomers could come.`;
  if (r.lairFullHours > hours * 0.25)
    return `The lair was full for ${Math.round(r.lairFullHours)} of ${hours} hours, so the dragon stopped growing at ${r.final.dragon} paces.`;
  if (r.hungryHours > hours * 0.05) return `The greens ran short for ${Math.round(r.hungryHours)} hours, which slows every room.`;
  if (r.overflowHours > 0 && r.overflowHours / Math.max(1, sumHours(r)) > 0.1)
    return `About ${pct(r.overflowHours / sumHours(r))} of its kobold-hours had nowhere its weights wanted them, so they dug instead.`;
  if (r.raidsSent === 0 && sim.results.some((x) => x.raidsSent > 0))
    return `It never sent a raid: its raiding share never made a party of ${sim.settings.minRaiders} that could win.`;
  const digging = jobShares(r).digging;
  if (digging > 0.4) return `${pct(digging)} of its kobold-hours went on digging the den and lair rather than working a room.`;
  const fewest = sim.results.every((x) => r.final.kobolds <= x.final.kobolds);
  if (fewest) return `It ended with the fewest kobolds (${r.final.kobolds}), so every room had fewer hands.`;
  return '';
}

function sumHours(r: SplitResult): number {
  return Object.values(r.jobHours).reduce((n, x) => n + x, 0);
}

function joinAnd(xs: string[]): string {
  return xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : (xs[0] ?? '');
}

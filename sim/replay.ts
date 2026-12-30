// Playing T's own past warrens again. A save keeps a line for every finished
// warren (its site, bloodline, days, points and milestones), so each one can be
// started again the way it began and played by the sim for as many days. Some
// things aren't kept: which places had been found, and what each run spent its
// points on. The sim finds the places again and spends the points its own way.

import { TUNING } from '../src/game/tuning';
import { bandTop, enterDepths } from '../src/game/depths';
import { DRAGON_FORMS } from '../src/game/forms';
import { nextHeirTiers } from '../src/game/heirlooms';
import { newRun } from '../src/game/legacy';
import { foundWarren } from '../src/game/economy';
import { settle } from '../src/game/rooms';
import { TRUE_FORMS } from '../src/game/sites';
import { type GameState, type LineEntry, newGame } from '../src/game/state';
import { firstWarren } from './line';
import { spend } from './sendoff';
import { T0 } from './styles';

/** The bestiary entries a form's name stands for ("Jewelled gold dragon" is two). */
function formsIn(name: string | undefined): string[] {
  if (!name) return [];
  const low = name.toLowerCase();
  const out: string[] = low.includes('jewelled') ? ['jewelled'] : [];
  for (const [id, f] of Object.entries(DRAGON_FORMS)) if (low.includes(f.name.toLowerCase())) out.push(id);
  for (const f of TRUE_FORMS) if (low === f.name.toLowerCase()) out.push(f.id);
  return out;
}

/** The warren in `save`'s line that was run number `run`, as it started. */
export function startOf(save: GameState, run: number, seed: number): GameState {
  const line = save.legacy.line;
  const entry = line.find((e) => e.run === run);
  if (!entry) throw new Error(`There is no run ${run} in this save's line.`);
  if (run === 1) return firstWarren(seed);

  // the warren before it, just before its send-off
  const before = newGame(T0);
  before.seed = seed;
  const leg = before.legacy;
  const past = line.filter((e) => e.run < run);
  let tiers: Record<string, number> = {};
  for (const e of past) {
    leg.milestones = [...new Set([...leg.milestones, ...e.milestones])];
    leg.heirTiers = tiers;
    leg.bestiary = [...new Set([...leg.bestiary, ...formsIn(e.form)])];
    if (e !== past[past.length - 1]) tiers = nextHeirTiers(before);
  }
  const last = past[past.length - 1];
  leg.run = run - 1;
  leg.gate = Math.min(TUNING.legacy.runGates.length, run - 2);
  leg.record = Math.max(0, ...past.map((e) => e.size));
  leg.line = past.filter((e) => e !== last).map((e) => structuredClone(e));
  leg.reached = [...(last?.milestones ?? [])];
  leg.points = past.reduce((n, e) => n + e.points, 0);
  leg.hourglass = leg.milestones.includes('raid:ancient-keep') || (save.legacy.hourglass && usesHourglass(past.concat(entry)));
  leg.relics = [...new Set(past.flatMap((e) => Array.from({ length: Math.max(0, (e.depth ?? 0) - 1) }, (_, i) => i + 1)))];
  leg.works = Object.fromEntries(
    Object.entries(save.legacy.works)
      .map(([id, w]) => {
        const shares = w.shares.filter((x) => x.run < run);
        return [
          id,
          { era: w.era, shares: shares.map((x) => ({ ...x })), doneRun: w.doneRun > 0 && w.doneRun < run ? w.doneRun : 0 },
        ] as const;
      })
      .filter(([, w]) => w.shares.length),
  );
  spend(before);

  const s = newRun(before, T0);
  Object.assign(s.legacy, {
    bloodline: { ...(entry.blood ?? {}) },
    era: entry.era ?? 0,
    gen: entry.gen ?? 0,
    parent: entry.parent ?? 0,
    parent2: entry.parent2 ?? 0,
  });
  const site = entry.site ?? 'old-cave';
  if (site !== s.legacy.site) settle(s, site);
  // the save keeps how deep a warren got, not where it started: the top of the band its parent reached
  if (site === 'depths') enterDepths(s, bandTop(line.find((e) => e.run === entry.parent)?.depth ?? 1));
  foundWarren(s, { name: entry.chief }, T0);
  s.newcomer = 'auto';
  return s;
}

function usesHourglass(past: LineEntry[]): boolean {
  return past.some((e) => (e.parent ?? 0) > 0 && e.parent !== e.run - 1);
}

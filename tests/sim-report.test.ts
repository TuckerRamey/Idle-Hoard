// `npm run sim:old`: three weeks of the scripted player, printed day by day.
// Skipped in a plain `npm test` because it takes a while.
import { it } from 'vitest';
import { simulate, simulateRuns } from './sim-player';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
// on by `npm run sim:old` itself, so it needs no SIM=1 (which Windows' shell can't set)
const sim = env.SIM ?? (env.npm_lifecycle_event === 'sim:old' ? '1' : undefined);

it.runIf(sim)(
  'report',
  () => {
    const days = Number(env.SIM_DAYS ?? 21);
    const r = simulate(days, Number(env.SIM_EVERY ?? 1800));
    const out: string[] = [];
    out.push(`Hatched at hour ${r.hatchHours}, research opened at hour ${r.researchHours}, first raid at hour ${r.firstRaidHours}.`);
    out.push('day  kobolds  dragon  research  worth        lost  places  named  colonists');
    for (const d of r.days)
      out.push(
        `${String(d.day).padStart(3)}  ${String(d.kobolds).padStart(7)}  ${String(d.size).padStart(6)}  ${String(d.research).padStart(8)}  ${String(d.worth).padStart(11)}  ${String(d.died).padStart(4)}  ${String(d.discoveries).padStart(6)}  ${String(d.named).padStart(5)}  ${String(d.colonists).padStart(9)}`,
      );
    out.push(
      `Colony sites found at hours: ${r.sitesFound.join(', ') || 'none'}. Founded: ${r.colonies.map((c) => `${c.kind} at ${c.hours.toFixed(0)}h`).join(', ') || 'none'}.`,
    );
    out.push('Research, in order (hour started):');
    out.push(r.researchTimes.map((x) => `${x.id} ${x.hours.toFixed(0)}h`).join(', '));
    console.log(out.join('\n'));
  },
  600_000,
);

// `SIM_RUNS=5 npm run sim:old`: several runs back to back, each ending after SIM_DAYS (default 14).
it.runIf(sim && env.SIM_RUNS)(
  'runs',
  () => {
    const runs = simulateRuns(Number(env.SIM_RUNS), Number(env.SIM_DAYS ?? 14), Number(env.SIM_EVERY ?? 1800));
    const out = ['run  dragon  kobolds  worth        shine  adult  market  points  heirlooms / ranks'];
    for (const r of runs)
      out.push(
        `${String(r.run).padStart(3)}  ${String(r.size).padStart(6)}  ${String(r.kobolds).padStart(7)}  ${String(r.worth).padStart(11)}  ${String(r.shine).padStart(5)}  ${String(r.adultDay ?? '-').padStart(5)}  ${String(r.marketDay ?? '-').padStart(6)}  ${String(r.points).padStart(6)}  ${r.heirlooms} / ${r.ranks}  [${r.milestones.join(', ')}]`,
      );
    console.log(out.join('\n'));
  },
  1_200_000,
);

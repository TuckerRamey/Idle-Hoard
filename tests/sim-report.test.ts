// `npm run sim`: three weeks of the scripted player, printed day by day.
// Skipped in a plain `npm test` because it takes a while.
import { it } from 'vitest';
import { simulate } from './sim-player';

const env = ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {});

it.runIf(env.SIM)('report', () => {
  const days = Number(env.SIM_DAYS ?? 21);
  const r = simulate(days, Number(env.SIM_EVERY ?? 1800));
  const out: string[] = [];
  out.push(`Hatched at hour ${r.hatchHours}, research opened at hour ${r.researchHours}, first raid at hour ${r.firstRaidHours}.`);
  out.push('day  kobolds  dragon  research  worth        lost  places  named  colonists');
  for (const d of r.days)
    out.push(`${String(d.day).padStart(3)}  ${String(d.kobolds).padStart(7)}  ${String(d.size).padStart(6)}  ${String(d.research).padStart(8)}  ${String(d.worth).padStart(11)}  ${String(d.died).padStart(4)}  ${String(d.discoveries).padStart(6)}  ${String(d.named).padStart(5)}  ${String(d.colonists).padStart(9)}`);
  out.push(`Colony sites found at hours: ${r.sitesFound.join(', ') || 'none'}. Founded: ${r.colonies.map((c) => `${c.kind} at ${c.hours.toFixed(0)}h`).join(', ') || 'none'}.`);
  out.push('Research, in order (hour started):');
  out.push(r.researchTimes.map((x) => `${x.id} ${x.hours.toFixed(0)}h`).join(', '));
  console.log(out.join('\n'));
}, 600_000);

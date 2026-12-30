// The scripted player checks the time targets from the plan. `npm run sim`
// (sim/) plays whole lines of warrens; this is only the first days.
import { describe, expect, it } from 'vitest';
import { simulate } from './sim-player';

describe('pacing (scripted player, checking in every 30 minutes)', () => {
  const r = simulate(3, 1800);
  it('hatches in the first hour', () => expect(r.hatchHours!).toBeLessThanOrEqual(1));
  it('opens research around hour 4', () => expect(r.researchHours!).toBeLessThanOrEqual(5));
  it('first raids at the start of day two', () => {
    expect(r.firstRaidHours!).toBeGreaterThanOrEqual(18);
    expect(r.firstRaidHours!).toBeLessThanOrEqual(30);
  });
  it('about 30 kobolds on day one, not hundreds', () => {
    expect(r.days[0]!.kobolds).toBeGreaterThan(15);
    expect(r.days[0]!.kobolds).toBeLessThan(60);
  });
});

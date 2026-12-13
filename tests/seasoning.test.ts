import { describe, expect, it } from 'vitest';
import { hoardNeed, seasonCost, seasoningNow } from '../src/game/dragon';
import { adultGrow, growRate } from '../src/game/dragon-step';
import { tick } from '../src/game/tick';
import { inTree, projectCost, researchDef, tierOf } from '../src/game/research';
import { TUNING } from '../src/game/tuning';
import { game, hatched } from './helpers';

const spiced = researchDef('spiced-meat')!;

function adult(size = TUNING.adultSize) {
  const s = hatched(game(), size);
  s.research.done.push('scientific-method', 'spiced-meat');
  s.rooms.lair!.size = 1e5;
  s.res.meat = 1e7;
  s.res.greens = 1e7;
  return s;
}

describe('growing past Adult', () => {
  it('grows at a quarter speed on plain meat, and full speed before Adult', () => {
    const young = hatched(game(), TUNING.adultSize - 1);
    const old = hatched(game(), TUNING.adultSize);
    expect(adultGrow(young)).toBe(1);
    expect(adultGrow(old)).toBe(TUNING.adultSlow);
    expect(growRate(old) / growRate(young)).toBeCloseTo(TUNING.adultSlow, 5);
  });

  it('each metal up the ladder grows it faster', () => {
    const s = adult();
    for (const m of ['copper', 'silver', 'gold', 'platinum'] as const) {
      s.dragon.seasoning = m;
      s.res[m] = 1e9;
      expect(adultGrow(s)).toBe(TUNING.seasonGrow[m]);
    }
  });

  it('falls back to the next metal down, then plain meat, and does nothing without Spiced meat', () => {
    const s = adult();
    s.dragon.seasoning = 'gold';
    s.res.silver = 1e9;
    expect(seasoningNow(s)).toBe('silver');
    s.res.silver = 0;
    expect(seasoningNow(s)).toBe('none');
    s.res.gold = 1e9;
    s.research.done = s.research.done.filter((x) => x !== 'spiced-meat');
    expect(seasoningNow(s)).toBe('none');
  });

  it('eats 2% of the hoard need a day in the chosen metal, and keeps count of the hours', () => {
    const s = adult(300);
    s.dragon.seasoning = 'gold';
    s.res.platinum = hoardNeed(400) / 1000; // enough hoard to grow
    s.res.gold = 1e6;
    const perHour = seasonCost(s, 'gold');
    expect(perHour * 24 * 100).toBeCloseTo(hoardNeed(300) * TUNING.seasonCostPerDay, 3);
    const before = s.res.gold;
    const r = tick(s, 3600);
    expect(before - s.res.gold).toBeGreaterThan(perHour * 0.999);
    expect(before - s.res.gold).toBeLessThan(perHour * 1.03); // it grew 3 paces, so it costs a little more by the end
    expect(s.dragon.seasoned.gold).toBeCloseTo(1, 5);
    expect(r.events.some((e) => e.includes('gold'))).toBe(true);
    expect(s.dragon.size).toBeCloseTo(300 + TUNING.growPerHour * TUNING.seasonGrow.gold, 3);
  });
});

describe('Spiced meat', () => {
  it('only shows once a dragon has reached Adult, in this run or any before', () => {
    const s = hatched(game(), 150);
    expect(inTree(s, spiced)).toBe(false);
    s.dragon.size = TUNING.adultSize;
    expect(inTree(s, spiced)).toBe(true);
    const later = game();
    later.legacy.record = 250;
    expect(inTree(later, spiced)).toBe(true);
  });

  it('costs by its tier, whatever else is done', () => {
    const s = game();
    const base = projectCost(s, spiced);
    expect(base.points).toBeCloseTo(spiced.points * TUNING.tierCostRise ** (tierOf(spiced) - 1));
    s.research.done.push('scientific-method', 'moss-terraces', 'shoring', 'tunnel-maps');
    expect(projectCost(s, spiced)).toEqual(base);
  });
});

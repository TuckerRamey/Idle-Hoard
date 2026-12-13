import { describe, expect, it } from 'vitest';
import { hoardNeed, isJewelled, jewels } from '../src/game/dragon';
import { garnishPerDay, nextGarnish } from '../src/game/dragon-step';
import { shine } from '../src/game/economy';
import { tick } from '../src/game/tick';
import { jewelledGems, kindsOpen } from '../src/game/expeditions';
import { inTree, researchDef } from '../src/game/research';
import { newRun } from '../src/game/legacy';
import { TUNING } from '../src/game/tuning';
import { game, hatched, T0 } from './helpers';

function feasting(size = 300) {
  const s = hatched(game(), size);
  s.research.done.push('scientific-method', 'spiced-meat', 'jewelled-feasts');
  s.rooms.lair!.size = 1e5;
  s.res.meat = 1e7;
  s.res.greens = 1e7;
  s.res.platinum = hoardNeed(size + 100) / 1000;
  s.dragon.garnish = true;
  return s;
}

describe('gem garnish', () => {
  it('eats 1 gem a day for every 100 paces', () => {
    const s = feasting(300);
    expect(garnishPerDay(s)).toBeCloseTo(3, 5);
    s.gems.quartz = 100;
    tick(s, 24 * 3600);
    // it grows a little over the day, so a little over 3
    expect(100 - s.gems.quartz).toBeGreaterThanOrEqual(3);
    expect(100 - s.gems.quartz).toBeLessThanOrEqual(4);
    expect(s.dragon.eaten.quartz).toBe(100 - s.gems.quartz);
  });

  it('takes the cheapest kind not yet in its hide first', () => {
    const s = feasting();
    s.gems.quartz = 5;
    s.gems.ruby = 5;
    expect(nextGarnish(s)).toBe('quartz');
    s.dragon.eaten.quartz = TUNING.jewelEaten;
    expect(nextGarnish(s)).toBe('ruby');
    s.gems.ruby = 0;
    expect(nextGarnish(s)).toBe('quartz');
  });

  it('ten of a kind set a jewel: +2% shine each, jewelled at 5', () => {
    const s = feasting();
    const before = shine(s);
    const kinds = ['quartz', 'amber', 'garnet', 'amethyst'];
    for (const k of kinds) s.dragon.eaten[k] = TUNING.jewelEaten;
    expect(jewels(s)).toHaveLength(4);
    expect(shine(s) / before).toBeCloseTo(1 + 4 * TUNING.jewelShine, 5);
    expect(isJewelled(s)).toBe(false);
    expect(jewelledGems(s)).toBe(1);
    s.dragon.eaten.sapphire = TUNING.jewelEaten;
    expect(isJewelled(s)).toBe(true);
    expect(jewelledGems(s)).toBe(TUNING.jewelledGems);
  });

  it('says when a jewel sets', () => {
    const s = feasting(1000); // 10 gems a day
    s.gems.amber = 50;
    s.dragon.eaten.amber = TUNING.jewelEaten - 1;
    const r = tick(s, 6 * 3600);
    expect(r.events.some((e) => e.includes('amber has set'))).toBe(true);
  });

  it('does nothing until Jewelled feasts, or with the garnish off', () => {
    const s = feasting();
    s.gems.quartz = 10;
    s.dragon.garnish = false;
    tick(s, 24 * 3600);
    expect(s.gems.quartz).toBe(10);
    s.dragon.garnish = true;
    s.research.done = s.research.done.filter((x) => x !== 'jewelled-feasts');
    tick(s, 24 * 3600);
    expect(s.gems.quartz).toBe(10);
  });
});

describe('gem veins and Jewelled feasts', () => {
  it('explorers can find gem veins once they read seams', () => {
    const s = game();
    expect(kindsOpen(s).some((k) => k.id === 'gem-vein')).toBe(false);
    s.research.done.push('seam-reading');
    expect(kindsOpen(s).some((k) => k.id === 'gem-vein')).toBe(true);
  });

  it('Jewelled feasts shows once a gem vein has been worked, and stays seen in later runs', () => {
    const def = researchDef('jewelled-feasts')!;
    const s = game();
    expect(inTree(s, def)).toBe(false);
    s.discoveries.push({ id: 1, kind: 'gem-vein', name: 'Gem vein', left: 100, total: 100, danger: 0, n: 5, foundAt: T0, deathAcc: 0 });
    s.idle = 5;
    tick(s, 3600);
    expect(s.legacy.seen).toContain('gem-vein');
    expect(inTree(s, def)).toBe(true);
    expect(newRun(s, T0 + 3600).legacy.seen).toContain('gem-vein');
  });
});

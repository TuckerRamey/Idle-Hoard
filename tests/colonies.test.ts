import { describe, expect, it } from 'vitest';
import { advanceTo, tick } from '../src/game/tick';
import { colonyRoom, foundBlocked, foundColony, foundingCost, rollSite, setFocus, siteChance } from '../src/game/colonies';
import { SITE_KINDS, siteKind, siteSeat } from '../src/game/colony-sites';
import { appoint, seats } from '../src/game/named';
import { TUNING } from '../src/game/tuning';
import { game, H, T0 } from './helpers';

function withWayfinding() {
  const s = game();
  s.research.done.push('scientific-method', 'tunnel-maps', 'wayfinding');
  return s;
}

/** A site found, with a named kobold seated as its warden. */
function seated() {
  const s = withWayfinding();
  s.colonies.sites.push({ id: 1, kind: 'dwarf-hall', foundAt: T0, colony: null });
  s.colonies.nextId = 2;
  s.idle = 1;
  s.candidates[siteSeat(1)] = [{ name: 'Bold', perk: 'taskmaster', look: 0 }];
  const k = appoint(s, siteSeat(1), 0, T0)!;
  expect(k).not.toBe(null);
  return { s, k };
}

describe('colonies', () => {
  it('sites only turn up after Wayfinding, and bad luck makes them likelier', () => {
    const s = game();
    expect(siteChance(s)).toBe(0);
    expect(rollSite(s, T0, () => 0)).toBe(null);
    s.research.done.push('scientific-method', 'tunnel-maps', 'wayfinding');
    const first = siteChance(s);
    expect(first).toBeCloseTo(TUNING.colony.siteChance);
    expect(rollSite(s, T0, () => 0.999)).toBe(null);
    expect(siteChance(s)).toBeGreaterThan(first);
    // enough misses always finds one
    s.colonies.misses = 1000;
    expect(rollSite(s, T0, () => 0.999)).toMatch(/found/);
    expect(s.colonies.sites.length).toBe(1);
    expect(s.colonies.misses).toBe(0);
    // the next site is rarer
    expect(siteChance(s)).toBeLessThan(first);
  });

  it('each site opens a warden seat, and a seated warden can found the colony if the warren can pay', () => {
    const { s, k } = seated();
    expect(seats(s)).toContain(siteSeat(1));
    expect(k.elderSince).toBe(T0);
    const c = foundingCost(s);
    expect(foundBlocked(s, 1)).toMatch(/Short of/);
    s.idle = c.kobolds + 5;
    s.res.wood = c.wood;
    s.res.stone = c.stone;
    s.res.greens = c.greens;
    expect(foundBlocked(s, 1)).toBe(null);
    expect(foundColony(s, 1, T0)).toMatch(/led/);
    expect(s.idle).toBe(5);
    expect(s.res.wood).toBe(0);
    expect(s.colonies.sites[0]!.colony?.pop).toBe(c.kobolds);
    // the next colony costs more
    expect(foundingCost(s).wood).toBeGreaterThan(c.wood);
  });

  it('a site with no warden cannot be founded', () => {
    const s = withWayfinding();
    s.colonies.sites.push({ id: 1, kind: 'warm-vents', foundAt: T0, colony: null });
    s.idle = 1000;
    s.res.wood = s.res.stone = s.res.greens = 1e6;
    expect(foundBlocked(s, 1)).toMatch(/warden/);
  });

  it('a colony grows toward what its site holds and sends its focus home', () => {
    const { s } = seated();
    s.colonies.sites[0]!.colony = { focus: 'greens', second: 'meat', pop: 30, foundedAt: T0 };
    tick(s, 10 * 3600);
    expect(s.colonies.sites[0]!.colony.pop).toBeCloseTo(30 + 10 * TUNING.colony.growPerHour * siteKind('dwarf-hall').grow, 0);
    setFocus(s, 1, 'copper', 'stone');
    const copper = s.res.copper;
    const iron = s.res.iron;
    s.res.greens = 1e5;
    tick(s, 3600);
    expect(s.res.copper).toBeGreaterThan(copper);
    expect(s.res.iron).toBeGreaterThan(iron); // the dwarf hall has iron
    advanceTo(s, s.lastTick + 30 * 24 * H);
    expect(s.colonies.sites[0]!.colony.pop).toBeLessThanOrEqual(colonyRoom(s, 1));
  });

  it('every site kind has a name and some text', () => {
    for (const k of SITE_KINDS) {
      expect(k.name.length).toBeGreaterThan(0);
      expect(k.text.length).toBeGreaterThan(0);
    }
  });
});

describe('colony income', () => {
  it('a food colony counts toward the greens grown an hour', async () => {
    const { food } = await import('../src/game/economy');
    const { colonyIncome } = await import('../src/game/colonies');
    const s = withWayfinding();
    s.colonies.sites.push({ id: 1, kind: 'dwarf-hall', foundAt: T0, colony: { focus: 'greens', second: 'meat', pop: 40, foundedAt: T0 } });
    const g = colonyIncome(s).greens ?? 0;
    expect(g).toBeGreaterThan(0);
    const before = food(s).made;
    s.colonies.sites[0]!.colony = null;
    expect(before - food(s).made).toBeCloseTo(g, 6);
  });
});

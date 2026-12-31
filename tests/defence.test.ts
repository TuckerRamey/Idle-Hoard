import { describe, expect, it } from 'vitest';
import { crusadeArmy, defendHome, dragonHome, homeDefence, homeLossSeverity, hoardFury } from '../src/game/defence';
import { dragonPower, raidBoost } from '../src/game/raids';
import { TUNING } from '../src/game/tuning';
import { gear, game, H, hatched, T0 } from './helpers';

const C = TUNING.combat;

describe('defence at home (plans/combat.md step 2)', () => {
  it('the dragon defends with hoard fury only when home and rested', () => {
    const s = hatched(game(), 200);
    s.res.copper = 1e6;
    expect(hoardFury(s)).toBeGreaterThan(1);
    expect(homeDefence(s, T0).dragon).toBeCloseTo(dragonPower(s) * hoardFury(s) * raidBoost(s));
    s.dragon.restUntil = T0 + H;
    expect(dragonHome(s, T0)).toBe(false);
    expect(homeDefence(s, T0).dragon).toBe(0);
  });

  it('idle kobolds fight at ×1 with their kit; guards at ×2 get the kit first', () => {
    const s = hatched(game(), 100);
    s.idle = 10;
    s.gear.iron = 0;
    const b = raidBoost(s);
    expect(homeDefence(s, T0, 0).idle).toBeCloseTo(10 * b);
    s.gear.iron = 5;
    const d = homeDefence(s, T0, 5);
    expect(d.guardGear).toEqual(gear({ iron: 5 }));
    expect(d.idleGear).toEqual(gear());
    expect(d.watch).toBeCloseTo(5 * C.kit.iron * C.watch * b);
  });

  it('a close loss takes less than a rout; a win takes nothing', () => {
    expect(homeLossSeverity(1.1)).toBe(0);
    expect(homeLossSeverity(0.9)).toBeCloseTo(0.25);
    expect(homeLossSeverity(0.5)).toBe(1);
    const s = hatched(game(), 50);
    s.idle = 0;
    s.res.wood = 1000;
    s.res.copper = 10_000;
    // a rout: no dragon home, nobody idle, a huge attack
    s.dragon.restUntil = T0 + H;
    const o = defendHome(s, 1e6, 'the deep', ['the dark'], T0, () => 0.5, 0);
    expect(o.won).toBe(false);
    expect(o.taken.wood).toBe(1000 * C.homeStores);
    expect(o.taken.copper).toBe(10_000 * C.homeHoard);
    const w = hatched(game(), 500);
    w.res.wood = 1000;
    const ow = defendHome(w, 1, 'the deep', ['the dark'], T0, () => 0.5, 0);
    expect(ow.won).toBe(true);
    expect(ow.trophies).toBe(1);
    expect(w.res.wood).toBe(1000);
  });

  it('the crusade: 1.2 × the castle at era 1, ×1.15 an era, ×1.5 each return', () => {
    expect(crusadeArmy(1)).toBeCloseTo(24_000);
    expect(crusadeArmy(4)).toBeCloseTo(24_000 * 1.15 ** 3);
    expect(crusadeArmy(4, 1)).toBeCloseTo(24_000 * 1.15 ** 3 * 1.5);
  });
});

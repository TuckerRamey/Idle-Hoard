import { describe, expect, it } from 'vitest';
import { targetDef } from '../src/game/data';
import {
  bandMight,
  carryWeight,
  dragonMight,
  fightResult,
  hardiness,
  lootShare,
  marginLoss,
  raidOdds,
  raidReturn,
  sendRaid,
  takeLoot,
  winChance,
} from '../src/game/raids';
import { TUNING } from '../src/game/tuning';
import { gear, game, H, hatched, T0 } from './helpers';

const C = TUNING.combat;

describe('strength in parts (plans/combat.md)', () => {
  it('dragon might is size + size² ÷ 250', () => {
    expect(dragonMight(100)).toBeCloseTo(140);
    expect(dragonMight(1000)).toBeCloseTo(5000);
  });

  it('kobolds: kit × trained, kit going to the trained first, × the line', () => {
    const s = hatched(game(), 100);
    expect(bandMight(s, 10, gear(), 0)).toBeCloseTo(10);
    expect(bandMight(s, 10, gear({ iron: 10 }), 0)).toBeCloseTo(30);
    expect(bandMight(s, 10, gear({ iron: 10 }), 10)).toBeCloseTo(45);
    // 4 in kit, 4 trained: the 4 trained wear it
    expect(bandMight(s, 10, gear({ iron: 4 }), 4)).toBeCloseTo(4 * 4.5 + 6);
    s.legacy.bloodline = { 'tough-hides': 2, 'fire-hardened': 1 };
    expect(hardiness(s)).toBeCloseTo(C.hardiness ** 3);
    expect(bandMight(s, 10, gear(), 0)).toBeCloseTo(10 * C.hardiness ** 3);
  });
});

describe('fights by margin', () => {
  it('luck of ±20%: sure loss under 0.83, sure win from 1.25, even at 1', () => {
    expect(winChance(0.8)).toBe(0);
    expect(winChance(1)).toBeCloseTo(0.5);
    expect(winChance(1.25)).toBeCloseTo(1);
  });

  it('close wins loot less and cost more', () => {
    expect(lootShare(1)).toBeCloseTo(0.5);
    expect(lootShare(1.5)).toBeCloseTo(1);
    expect(marginLoss(0.3, 1, true)).toBeCloseTo(0.3);
    expect(marginLoss(0.3, 2, true)).toBeCloseTo(0.075);
    expect(marginLoss(0.3, 1, false)).toBeCloseTo(0.45);
    expect(fightResult(0.7)).toBe('rout');
    expect(fightResult(1.1)).toBe('narrow win');
    expect(fightResult(3)).toBe('crushing win');
  });

  it('a narrow win brings home half of what a clean one does', () => {
    const run = (q: number) => {
      const s = hatched(game(), 100);
      s.rooms.lair!.size = 1e5;
      sendRaid(s, 'farmstead', 0, T0);
      // even fight, so the roll sets the margin
      s.dragon.raid!.odds = 1;
      s.dragon.raid!.chance = 0.5;
      const before = s.res.copper;
      raidReturn(s, T0 + H, () => q);
      return s.res.copper - before;
    };
    const narrow = run(0.49); // margin just over 1
    const clean = run(0); // margin 1.2
    expect(narrow / clean).toBeCloseTo(0.5 / 0.7, 1);
  });

  it('the odds show the likely result in words', () => {
    const s = hatched(game(), 200);
    const o = raidOdds(s, targetDef('farmstead')!, 0);
    expect(o.best).toBe('crushing win');
  });
});

describe('carrying home by weight', () => {
  it('the dragon and the kobolds who came back set the weight; kit halves a kobold', () => {
    const s = hatched(game(), 100);
    expect(carryWeight(s, 10, 4)).toBe(100 * C.dragonCarry + 6 * C.koboldCarry + 4 * C.kitCarry);
  });

  it('a short load keeps the best worth for its weight and leaves the cheap coin', () => {
    const s = hatched(game(), 100);
    s.rooms.lair!.size = 1e6;
    const t = targetDef('market-town')!; // 10,000 silver, 500 gold
    const silver = s.res.silver;
    const gold = s.res.gold;
    const line = takeLoot(s, t, () => 0, 1, 2_500);
    expect(s.res.gold - gold).toBe(500);
    expect(s.res.silver - silver).toBe(2_000);
    expect(line).toContain('too heavy');
  });
});

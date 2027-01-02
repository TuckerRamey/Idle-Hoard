import { describe, expect, it } from 'vitest';
import { targetDef } from '../src/game/data';
import {
  bandMight,
  beats,
  carryWeight,
  dragonMight,
  fallen,
  fightResult,
  hardiness,
  lootShare,
  marginLoss,
  raidRest,
  shareOut,
  takeLoot,
} from '../src/game/raids';
import { TUNING } from '../src/game/tuning';
import { gear, game, hatched } from './helpers';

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
  it('equal strength beats a place: no luck either way', () => {
    expect(beats(0.999)).toBe(false);
    expect(beats(1)).toBe(true);
  });

  it('close fights loot less and cost more, and weaker ones grab a little', () => {
    expect([0.5, 0.75, 1, 1.25, 1.5, 3].map((m) => +lootShare(m).toFixed(3))).toEqual([0.15, 0.325, 0.5, 0.75, 1, 1]);
    expect([0.5, 0.75, 1, 2].map((m) => +marginLoss(0.3, m).toFixed(3))).toEqual([0.6, 0.4, 0.3, 0.075]);
    expect(raidRest(0.5)).toBeCloseTo(12);
    expect(raidRest(0.8)).toBe(TUNING.raidRestHours);
    expect(fightResult(0.7)).toBe('rout');
    expect(fightResult(1.1)).toBe('narrow win');
    expect(fightResult(3)).toBe('crushing win');
  });

  it('counts are whole, never more than there are, and add up to the total rounded', () => {
    expect(
      shareOut([
        [3, 0.5],
        [3, 0.5],
        [4, 0.5],
      ]),
    ).toEqual([1, 2, 2]);
    expect(
      shareOut([
        [0, 0.9],
        [1, 0.4],
        [1, 0.4],
      ]),
    ).toEqual([0, 0, 1]);
    expect(fallen(10, gear({ iron: 4 }), 0.5)).toEqual({ gear: gear({ iron: 1 }), none: 3, total: 4 });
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

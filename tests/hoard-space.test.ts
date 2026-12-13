import { describe, expect, it } from 'vitest';
import { hoardPaces, lairFree, lairUsable, store } from '../src/game/economy';
import { lairRoom } from '../src/game/dragon-step';
import { raidReturn, sendRaid } from '../src/game/raids';
import { tick } from '../src/game/tick';
import { TUNING } from '../src/game/tuning';
import { game, H, hatched, T0 } from './helpers';

const P = TUNING.hoardSpace.piecesPerPace;

describe("the hoard's room in the lair", () => {
  it('every metal packs the same, so finer metals take less room for their worth', () => {
    const s = game();
    s.res.copper = P;
    expect(hoardPaces(s)).toBeCloseTo(1);
    s.res.copper = 0;
    s.res.silver = P / 10; // the same worth as P copper
    expect(hoardPaces(s)).toBeCloseTo(0.1);
    s.gems.quartz = TUNING.hoardSpace.gemsPerPace;
    expect(hoardPaces(s)).toBeCloseTo(1.1);
  });

  it('the hoard comes first: the dragon only grows into the room it leaves', () => {
    const s = hatched(game(), 30);
    const usable = lairUsable(s);
    s.res.copper = 20 * P;
    expect(lairRoom(s)).toBeCloseTo(usable - 20);
    expect(lairFree(s)).toBeCloseTo(usable - 20 - 30);
    s.res.meat = 1e6;
    s.res.platinum = 1000; // plenty of worth for the dragon, little room
    tick(s, 40 * 3600);
    expect(s.dragon.size).toBeLessThanOrEqual(lairRoom(s) + 1e-6);
    expect(s.dragon.why).toBe('lair');
  });

  it('a full lair takes no more metal, and raid loot that does not fit is left behind', () => {
    const s = hatched(game(), 60);
    s.res.copper = (lairUsable(s) - 60 - 0.5) * P;
    expect(store(s, 'copper', P)).toBeCloseTo(0.5 * P);
    expect(lairFree(s)).toBeCloseTo(0);
    expect(store(s, 'copper', 100)).toBe(0);
    const before = s.res.copper;
    sendRaid(s, 'farmstead', 0, T0);
    s.dragon.raid!.chance = 1;
    const r = raidReturn(s, T0 + H, () => 0.5);
    expect(s.res.copper).toBe(before);
    expect(r.lines.join(' ')).toMatch(/too full/);
  });
});

import { describe, expect, it } from 'vitest';
import { hoardNeed, meatNeed, sizeForHoard } from '../src/game/dragon';
import { lairRoom } from '../src/game/dragon-step';
import { hoardValue } from '../src/game/economy';
import { advanceTo, tick } from '../src/game/tick';
import { researchOpen } from '../src/game/research';
import { TUNING } from '../src/game/tuning';
import { game, H, hatched, T0 } from './helpers';

describe('the dragon', () => {
  it('the egg hatches once the hoard is worth enough', () => {
    const s = game();
    s.res.copper = TUNING.hatchWorth - 1;
    tick(s, 10);
    expect(s.dragon.hatched).toBe(true); // the Chief's copper tips it over
    expect(s.dragon.size).toBe(TUNING.hatchSize);
  });

  it('grows while fed and the hoard is big enough', () => {
    const s = hatched(game());
    s.res.platinum = 1e5;
    s.res.meat = 1e6;
    s.res.greens = 1e6;
    tick(s, 3 * 3600);
    expect(s.dragon.size).toBeCloseTo(10 + 3 * TUNING.growPerHour, 5);
    expect(s.dragon.why).toBe(null);
  });

  it("doesn't grow while hungry", () => {
    const s = hatched(game());
    s.res.platinum = 1e5;
    s.res.meat = 0;
    tick(s, 3600);
    expect(s.dragon.size).toBe(10);
    expect(s.dragon.why).toBe('hungry');
  });

  it("doesn't grow when the hoard is too small for it", () => {
    const s = hatched(game(), 100);
    s.rooms.lair!.size = 1000;
    s.res.copper = hoardNeed(100) - 1000;
    s.res.meat = 1e6;
    tick(s, 3600);
    expect(s.dragon.why).toBe('hoard');
    expect(s.dragon.size).toBe(100);
  });

  it('the hoard it needs grows exponentially, and the meat in step with its size', () => {
    expect(hoardNeed(110) / hoardNeed(100)).toBeCloseTo(TUNING.hoardNeedGrowth, 5);
    expect(hoardNeed(190) / hoardNeed(180)).toBeCloseTo(TUNING.hoardNeedGrowth, 5);
    // past Adult it rises more gently
    expect(hoardNeed(210) / hoardNeed(200)).toBeCloseTo(TUNING.adultNeedGrowth, 5);
    expect(hoardNeed(610) / hoardNeed(600)).toBeCloseTo(TUNING.adultNeedGrowth, 5);
    expect(sizeForHoard(hoardNeed(600))).toBeCloseTo(600, 5);
    const s = hatched(game(), 100);
    expect(meatNeed(s, 200) / meatNeed(s, 100)).toBeCloseTo(2 ** TUNING.meatExponent, 5);
    expect(sizeForHoard(hoardNeed(150))).toBeCloseTo(150, 5);
  });

  it('stops at the lair walls', () => {
    const s = hatched(game(), 69);
    s.res.platinum = 1e5;
    s.res.meat = 1e6;
    tick(s, 3600);
    expect(s.dragon.size).toBeCloseTo(lairRoom(s), 5);
    tick(s, 60);
    expect(s.dragon.why).toBe('lair');
  });

  it('opens research once the dragon grows to the research size', () => {
    const s = game();
    s.res.copper = TUNING.hatchWorth;
    s.res.meat = 1e6;
    advanceTo(s, T0 + 60_000);
    expect(s.dragon.hatched).toBe(true);
    expect(researchOpen(s)).toBe(false);
    s.res.platinum = 1e5;
    const hours = (TUNING.researchSize - s.dragon.size) / TUNING.growPerHour;
    advanceTo(s, T0 + 60_000 + (hours - 0.2) * H);
    expect(researchOpen(s)).toBe(false);
    advanceTo(s, T0 + 60_000 + (hours + 0.2) * H);
    expect(researchOpen(s)).toBe(true);
  });

  it('counts gems and every metal in the hoard', () => {
    const s = game();
    s.res.copper = 1;
    s.res.silver = 1;
    s.res.gold = 1;
    s.res.platinum = 1;
    s.gems.quartz = 1;
    expect(hoardValue(s)).toBe(1 + 10 + 100 + 1000 + 50);
  });
});

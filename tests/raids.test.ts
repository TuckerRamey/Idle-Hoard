import { describe, expect, it } from 'vitest';
import { targetDef } from '../src/game/data';
import { population } from '../src/game/economy';
import { raidBlocked, raidOdds, raidReturn, raidsOpen, sendRaid } from '../src/game/raids';
import { TUNING } from '../src/game/tuning';
import { game, H, hatched, T0 } from './helpers';

describe('raids', () => {
  it('open once the dragon is big enough', () => {
    const s = hatched(game(), TUNING.raidSize - 1);
    expect(raidsOpen(s)).toBe(false);
    s.dragon.size = TUNING.raidSize;
    expect(raidsOpen(s)).toBe(true);
  });

  it('show odds and likely losses before going, and gear lowers them', () => {
    const s = hatched(game(), 60);
    const t = targetDef('hamlet')!;
    const bare = raidOdds(s, t, 10);
    s.gear = 10;
    const geared = raidOdds(s, t, 10);
    expect(geared.chance).toBeGreaterThan(bare.chance);
    expect(geared.lossHigh).toBeLessThanOrEqual(bare.lossHigh);
    expect(bare.lossLow).toBeLessThanOrEqual(bare.lossHigh);
  });

  it('take kobolds from idle, and bring the survivors and loot home', () => {
    const s = hatched(game(), 200);
    s.rooms.lair.size = 1000;
    s.res.copper = 1e6;
    s.idle = 10;
    expect(sendRaid(s, 'farmstead', 10, T0)).toBe(true);
    expect(s.idle).toBe(0);
    expect(population(s)).toBe(10);
    expect(raidBlocked(s, targetDef('hamlet')!, T0)).toMatch(/away/);
    const r = raidReturn(s, T0 + H, () => 0.01);
    expect(population(s) + r.died).toBe(10);
    expect(s.res.copper).toBeGreaterThan(1e6);
    expect(s.dragon.cooldowns.farmstead).toBeGreaterThan(T0);
  });

  it('a failed raid against a stronger place hurts the dragon', () => {
    const s = hatched(game(), 50);
    sendRaid(s, 'kings-castle', 0, T0);
    raidReturn(s, T0 + 12 * H, () => 0.99);
    expect(s.dragon.restUntil).toBeGreaterThan(T0 + 12 * H + TUNING.hurtRestHours * H - 1);
  });

  it('losses come out of the kobolds who went, and onto the fear wall', () => {
    const s = hatched(game(), 50);
    s.idle = 20;
    sendRaid(s, 'village', 20, T0);
    const r = raidReturn(s, T0 + 3 * H, () => 0.001);
    expect(r.died).toBe(20);
    expect(Object.keys(s.fears).length).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from 'vitest';
import { targetDef } from '../src/game/data';
import { population } from '../src/game/rooms';
import { carryWeight, lootHome, raidBlocked, raidOdds, raidReturn, raidsOpen, sendRaid } from '../src/game/raids';
import { TUNING } from '../src/game/tuning';
import { game, H, hatched, T0 } from './helpers';

describe('raids', () => {
  it('open once the dragon is big enough', () => {
    const s = hatched(game(), TUNING.raidSize - 1);
    expect(raidsOpen(s)).toBe(false);
    s.dragon.size = TUNING.raidSize;
    expect(raidsOpen(s)).toBe(true);
  });

  it('show the losses before going, and gear lowers them', () => {
    const s = hatched(game(), 60);
    const t = targetDef('hamlet')!;
    const bare = raidOdds(s, t, 10);
    s.gear.iron = 10;
    const geared = raidOdds(s, t, 10);
    expect(geared.power).toBeGreaterThan(bare.power);
    expect(geared.lost).toBeLessThan(bare.lost);
  });

  it('take kobolds from idle, and bring the survivors and loot home', () => {
    const s = hatched(game(), 200);
    s.rooms.lair!.size = 1000;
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
    expect(s.dragon.lastRaid).toMatchObject({ target: 'farmstead', won: true, hurt: false, sent: 10, lost: r.died });
    expect(s.dragon.lastRaid!.loot).toMatch(/copper/);
  });

  it('a raid under half as strong as the place stays home', () => {
    const s = hatched(game(), 50);
    expect(raidOdds(s, targetDef('kings-castle')!, 0).tooWeak).toBe(true);
    expect(sendRaid(s, 'kings-castle', 0, T0)).toBe(false);
    expect(s.dragon.raid).toBeNull();
  });

  it('a weak raid grabs some loot and hurts the dragon, and opens nothing', () => {
    const s = hatched(game(), 150); // might 240 against the market town's 500
    s.rooms.lair!.size = 1e5;
    s.idle = 10;
    const o = raidOdds(s, targetDef('market-town')!, 10);
    expect([o.tooWeak, o.beats, o.hurt]).toEqual([false, false, true]);
    expect(sendRaid(s, 'market-town', 10, T0)).toBe(true);
    const r = raidReturn(s, T0 + 4 * H, () => 0.99);
    expect(r.died).toBe(o.lost);
    expect(s.dragon.restUntil).toBe(T0 + 4 * H + o.restHours * H);
    expect(o.restHours).toBeCloseTo(TUNING.hurtRestHours * 2);
    expect(s.res.gold).toBe(75); // 15% of 500
    expect(s.dragon.lastRaid).toMatchObject({ target: 'market-town', won: false, hurt: true });
    expect(s.legacy.beaten).toEqual([]);
    expect(s.dragon.wins).toEqual({});
    expect(s.oddities['raid-banners']).toBeUndefined();
    expect(s.dragon.cooldowns['market-town']).toBeGreaterThan(T0 + 4 * H);
  });

  it('what the panel shows is what happens, whatever the dice', () => {
    for (const [id, size] of [
      ['village', 100],
      ['village', 130],
      ['market-town', 200],
      ['market-town', 320],
      ['dwarf-hold', 330],
    ] as const)
      for (const q of [0, 0.3, 0.7, 0.999]) {
        const s = hatched(game(), size);
        s.rooms.lair!.size = 1e6;
        s.idle = 23;
        s.gear.iron = 9;
        s.gear.mithril = 4;
        const t = targetDef(id)!;
        const o = raidOdds(s, t, 23);
        const shown = lootHome(s, t, o.loot, carryWeight(s, 23 - o.lost, o.geared - o.lostGeared)).loot;
        const had = { ...s.res };
        expect(sendRaid(s, id, 23, T0)).toBe(true);
        const r = raidReturn(s, T0 + H, () => q);
        expect(r.died).toBe(o.lost);
        expect(13 - s.gear.iron - s.gear.mithril).toBe(o.lostGeared);
        expect(s.dragon.lastRaid!.won).toBe(o.beats);
        expect(s.dragon.lastRaid!.hurt).toBe(o.hurt);
        for (const m of ['copper', 'silver', 'gold', 'iron'] as const) expect(s.res[m] - had[m]).toBe(shown[m] ?? 0);
      }
  });

  it('losses come out of the kobolds who went, and onto the fear wall', () => {
    const s = hatched(game(), 90);
    s.idle = 20;
    expect(sendRaid(s, 'village', 20, T0)).toBe(true);
    const r = raidReturn(s, T0 + 3 * H, () => 0.999);
    expect(r.died).toBe(8); // 142 strong against 200, ×0.71: 30% ÷ 0.71 of 20
    expect(s.idle).toBe(12);
    expect(Object.keys(s.fears).length).toBeGreaterThan(0);
  });
});

describe('places that grow', () => {
  it('each win makes a place richer, better guarded and slower to rebuild', async () => {
    const { targetPower, targetLoot, rebuildHours, winsAt, tripHours } = await import('../src/game/raids');
    const { targetDef } = await import('../src/game/data');
    const s = hatched(game(), 200);
    s.res.platinum = 1e5;
    const farm = targetDef('farmstead')!;
    const R = TUNING.raids;
    expect(tripHours(s, farm)).toBeCloseTo(farm.hours * Math.sqrt(50 / 200));
    const t = T0;
    expect(sendRaid(s, 'farmstead', 0, t)).toBe(true);
    expect(s.dragon.raid!.until).toBe(t + tripHours(s, farm) * H);
    raidReturn(s, t + H, () => 0.5);
    expect(winsAt(s, 'farmstead')).toBe(1);
    expect(targetPower(s, farm)).toBeCloseTo(farm.power * R.defenseGrowth);
    expect(targetLoot(s, farm).copper).toBe(Math.round(farm.loot.copper! * R.lootGrowth));
    expect(s.dragon.cooldowns.farmstead).toBe(t + H + rebuildHours(s, farm) * H);
    // a grab doesn't count
    s.dragon.cooldowns = {};
    s.dragon.restUntil = 0;
    sendRaid(s, 'farmstead', 0, t + 10 * H);
    s.dragon.raid!.odds = 1.3;
    raidReturn(s, t + 11 * H, () => 0.5);
    expect(winsAt(s, 'farmstead')).toBe(1);
    // loot stops growing at the cap
    s.dragon.wins.farmstead = 100;
    expect(targetLoot(s, farm).copper).toBe(farm.loot.copper! * R.lootCap);
  });
});

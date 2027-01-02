import { describe, expect, it } from 'vitest';
import { nextJob } from '../src/game/craft';
import { DEEP_TARGETS, targetDef, TARGETS } from '../src/game/data';
import { deepRaidStep, defenceNeeded, deepRaidStrength, noise, raidEvery } from '../src/game/deep-raids';
import { guardsShort, homeDefence } from '../src/game/defence';
import { deepPlaces, depthDanger, stairCost, stairStep } from '../src/game/depths';
import { moveDown, stairLosses, watchFull } from '../src/game/descend';
import { assign } from '../src/game/economy';
import { newRunInDepths } from '../src/game/legacy';
import { LORE } from '../src/game/lore';
import { bandMight, raidBlocked, raidReturn, sendRaid, takeLoot, targetLoot, targetPower } from '../src/game/raids';
import { inTree, mult, researchDef } from '../src/game/research';
import { normalize } from '../src/game/save';
import type { GameState } from '../src/game/state';
import { HOUR, TUNING } from '../src/game/tuning';
import { gear, game, T0 } from './helpers';

const DAY = 86_400_000;
const D = TUNING.depths;
const C = TUNING.combat;

function deep(depth = 1): GameState {
  const s = newRunInDepths(game(), T0 + DAY, depth);
  s.chief = { name: 'Snik' };
  s.dragon.hatched = true;
  s.dragon.size = 300;
  s.dragon.restUntil = 0;
  s.lastTick = T0 + DAY;
  return s;
}

function withWatch(s: GameState, size = 100) {
  s.rooms.watch = { size };
  return s;
}

describe('deep places', () => {
  it('24 of them, two a depth, six to a band', () => {
    expect(DEEP_TARGETS.length).toBe(24);
    expect(new Set(DEEP_TARGETS.map((t) => t.id)).size).toBe(24);
    for (let b = 0; b < 4; b++) expect(DEEP_TARGETS.filter((t) => t.deep!.band === b).length).toBe(6);
    expect(targetDef(DEEP_TARGETS[5]!.id)).toBe(DEEP_TARGETS[5]);
  });

  it("a warren raids its own depth's places and those above it in the band, and nothing on the surface", () => {
    const s = deep(2);
    const t = T0 + DAY;
    const places = deepPlaces(s);
    expect(places.map((p) => p.deep!.band)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(places.filter((p) => !raidBlocked(s, p, t)).map((p) => p.deep!.slot)).toEqual([0, 0, 1, 1]);
    expect(raidBlocked(s, places[4]!, t)).toContain('depth 3');
    expect(raidBlocked(s, TARGETS[0]!, t)).toContain('surface');
    const up = game();
    up.dragon.hatched = true;
    up.dragon.size = 300;
    expect(raidBlocked(up, DEEP_TARGETS[0]!, t)).toContain('Depths');
  });

  it('they grow with the depth they sit at, lap after lap', () => {
    const s = deep(1);
    const quick = deepPlaces(s)[0];
    expect(targetPower(s, quick!)).toBeCloseTo(D.quickPower);
    const s4 = deep(4);
    const q4 = deepPlaces(s4)[0];
    expect(targetPower(s4, q4!)).toBeCloseTo(D.quickPower * D.placeRise ** 3);
    const s13 = deep(13); // the fungal deep again
    expect(targetPower(s13, deepPlaces(s13)[0]!)).toBeCloseTo(D.quickPower * D.placeRise ** 12);
    expect(deepPlaces(s13)[1]!.power).toBe(D.bigPower);
  });

  it('deep loot: eggs hatch, giant-forged arms are adamantite gear, oil goes in the lamps', () => {
    const s = deep(10); // the magma roots
    const arms = deepPlaces(s)[1];
    const before = s.gear.adamantite;
    takeLoot(s, arms!, () => 0.5);
    expect(s.gear.adamantite).toBeGreaterThan(before);
    const c = deep(7); // the buried city
    c.rooms.den!.size = 5000; // beds for all of them
    const idle = c.idle;
    takeLoot(c, deepPlaces(c)[0]!, () => 0.5);
    expect(c.idle).toBe(idle + (targetLoot(c, deepPlaces(c)[0]!).eggs ?? 0));
    expect(c.eggs).toBe(0);
    const f = deep(1);
    takeLoot(f, deepPlaces(f)[0]!, () => 0.5);
    expect(f.oil).toBe(targetLoot(f, deepPlaces(f)[0]!).oil);
  });

  it('the buried city always has something to read: From below', () => {
    const s = deep(7);
    s.idle = 0;
    const place = deepPlaces(s)[0];
    expect(sendRaid(s, place!.id, 0, T0 + DAY)).toBe(true);
    const r = raidReturn(s, s.dragon.raid!.until, () => 0);
    expect(r.lines.join()).toContain('in the lore');
    expect(s.legacy.lore['below-1']).toBeDefined();
    expect(LORE.filter((p) => p.chapter === 'below').length).toBe(8);
  });
});

describe('adamantite gear', () => {
  it('fights at ×20, worn before iron, by the trained first', () => {
    const s = deep(1);
    s.legacy.bloodline = {};
    s.legacy.relics = [];
    expect(bandMight(s, 3, gear({ iron: 1, adamantite: 1 }), 1)).toBeCloseTo(C.kit.adamantite * C.trained + C.kit.iron + C.kit.none);
  });

  it('is worked on once a relic from deep enough is held and there are enough iron sets', () => {
    const s = deep(1);
    s.research.done.push('iron-sense', 'crafting-elder', 'raid-gear');
    s.gear.iron = TUNING.craft.autoGear;
    s.crews.watch = 0;
    s.dragon.size = 1000;
    s.craft.dust.adamantite = 10;
    s.legacy.relics = [];
    expect(nextJob(s, 'gear')).toBe(null);
    s.legacy.relics = [D.adamantiteDepth];
    expect(nextJob(s, 'gear')).toEqual({ piece: 'adamantite', step: 'stack' });
    s.gear.iron -= 1;
    expect(nextJob(s, 'gear')).toEqual({ piece: 'iron', step: 'make' });
  });

  it('goes raiding first and comes home with whoever survives', () => {
    const s = deep(1);
    s.idle = 10;
    s.gear.adamantite = 3;
    s.gear.iron = 5;
    sendRaid(s, deepPlaces(s)[0]!.id, 10, T0 + DAY);
    expect([s.gear, s.dragon.raid!.gear]).toEqual([gear(), gear({ iron: 5, adamantite: 3 })]);
    raidReturn(s, s.dragon.raid!.until, () => 0.999);
    expect(s.gear).toEqual(gear({ iron: 5, adamantite: 3 }));
  });
});

describe('noise and deep raids', () => {
  it('noise: base, kobolds, hoard and digging', () => {
    const s = deep(1);
    for (const r of ['copper', 'silver', 'gold', 'platinum'] as const) s.res[r] = 0;
    s.idle = 0;
    s.crews = {};
    expect(noise(s)).toBeCloseTo(D.noise.base);
    s.idle = 200;
    expect(noise(s)).toBeCloseTo(D.noise.base + 2 * D.noise.per100);
    expect(raidEvery(s)).toBeCloseTo(D.raidEvery / noise(s));
    expect(deepRaidStrength(s)).toBeCloseTo(D.raidBase * depthDanger(s) * noise(s));
  });

  it('heard an hour ahead, then fought at home; a beaten raid leaves trophies', () => {
    const s = deep(1);
    s.idle = 20;
    const t = T0 + DAY;
    deepRaidStep(s, t, () => 0.5);
    const at = s.deepRaid.at;
    expect(at).toBeCloseTo(t + raidEvery(s) * HOUR * 1000, -3);
    expect(deepRaidStep(s, at - 2 * HOUR * 1000, () => 0.5).lines).toEqual([]);
    expect(deepRaidStep(s, at - 0.5 * HOUR * 1000, () => 0.5).lines.join()).toContain('Drums in the deep');
    // what it takes is settled now, however loud the warren gets
    const need = defenceNeeded(s);
    s.idle += 500;
    expect(deepRaidStrength(s)).toBeGreaterThan(need);
    expect(defenceNeeded(s)).toBe(need);
    s.idle -= 500;
    const greens = s.res.greens;
    const r = deepRaidStep(s, at, () => 0); // a 300-pace dragon at home holds it
    expect(r.lines.join()).toContain('beaten back');
    expect(s.res.greens).toBeGreaterThan(greens);
    expect(s.deepRaid.at).toBeGreaterThan(at);
    expect(s.deepRaid.warned).toBe(false);
  });

  it('with the dragon away the Watch holds the warren; guards who fall leave the Watch', () => {
    const s = withWatch(deep(5));
    s.idle = 40;
    assign(s, 'watch', 10);
    s.dragon.restUntil = Infinity; // away, as far as defending goes
    const home = homeDefence(s, T0 + DAY);
    expect(home.dragon).toBe(0);
    expect(home.watch).toBeCloseTo((home.idle / 30) * 10 * C.watch, 0);
    s.deepRaid.at = T0 + DAY;
    s.deepRaid.warned = true;
    for (const r of ['wood', 'stone'] as const) s.res[r] = 1000;
    const r = deepRaidStep(s, T0 + DAY, () => 0);
    expect(r.lines.join()).toContain("couldn't hold them");
    expect(s.res.wood).toBeLessThan(1000);
    expect(s.crews.watch).toBe(10 - (r.died - (40 - 10 - s.idle)));
  });

  it('the guards it says are missing are just enough, and equal strength holds', () => {
    const s = withWatch(deep(5), 1000);
    s.idle = 60;
    assign(s, 'watch', 10);
    s.dragon.restUntil = Infinity;
    const t = T0 + DAY;
    const need = defenceNeeded(s);
    const more = guardsShort(s, t, need);
    expect(more).toBeGreaterThan(0);
    const total = (n: number) => homeDefence(s, t, 10 + n, s.idle - n).total;
    expect(total(more)).toBeGreaterThanOrEqual(need);
    expect(total(more - 1)).toBeLessThan(need);
    const even = homeDefence(s, t).total;
    expect(guardsShort(s, t, even)).toBe(0);
    s.deepRaid = { at: t, warned: true, strength: even };
    expect(deepRaidStep(s, t, () => 0.999).lines.join()).toContain('beaten back');
  });

  it('nothing comes up on the surface, or before the egg hatches', () => {
    const s = game();
    expect(deepRaidStep(s, T0 + 10 * DAY, () => 0.5).lines).toEqual([]);
    const d = deep(1);
    d.dragon.hatched = false;
    deepRaidStep(d, T0 + DAY, () => 0.5);
    expect(d.deepRaid.at).toBe(0);
  });

  it("Watch drills and Deep tactics are only in the Depths' tree", () => {
    const s = deep(1);
    for (const id of ['watch-drills', 'deep-tactics']) {
      expect(inTree(s, researchDef(id)!)).toBe(true);
      expect(inTree(game(), researchDef(id)!)).toBe(false);
    }
    s.research.done.push('watch-drills');
    expect(mult(s, 'watch')).toBe(1.25);
  });
});

describe('the Watch and the stair', () => {
  it("a full Watch halves the stair's losses, and marches down with the warren", () => {
    const s = withWatch(deep(1), 50);
    s.idle = 300;
    const lost = stairLosses(s);
    assign(s, 'watch', 5);
    expect(watchFull(s)).toBe(true);
    expect(stairLosses(s)).toBeLessThan(lost);
    s.dragon.size = 10_000;
    stairStep(s, stairCost(s));
    moveDown(s, T0 + DAY);
    expect(s.rooms.watch?.size).toBe(50);
    expect(s.crews.watch).toBe(5);
  });

  it('saves keep adamantite gear and the next deep raid', () => {
    const s = deep(1);
    s.gear.adamantite = 4;
    s.deepRaid = { at: 123, warned: true, strength: 450 };
    const b = normalize(JSON.parse(JSON.stringify(s)), T0);
    expect([b.gear.adamantite, b.deepRaid]).toEqual([4, { at: 123, warned: true, strength: 450 }]);
  });
});

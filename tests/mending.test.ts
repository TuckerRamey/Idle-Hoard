import { describe, expect, it } from 'vitest';
import { craftStep, held, mendHours, nextJob, setLineOn, toMend } from '../src/game/craft';
import { TARGETS } from '../src/game/data';
import { defendHome, homeDefence } from '../src/game/defence';
import { capacity } from '../src/game/economy';
import { bandMight, damageShare, fighterParts, raidBoost, raidOdds, raidReturn, sendRaid, spareForRaid } from '../src/game/raids';
import { normalize } from '../src/game/save';
import type { GameState } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { gear, game, H, hatched, T0 } from './helpers';

const C = TUNING.combat;
const CR = TUNING.craft;
const farm = TARGETS[0]!;

/** A warren with a dragon, a workshop, three makers, and iron and wood to spare. */
function warren(size = 200): GameState {
  const s = hatched(game(), size);
  s.research.done.push('scientific-method', 'iron-sense', 'crafting-elder', 'raid-gear');
  s.crews.crafter = 3;
  s.res.iron = capacity(s, 'iron');
  s.res.wood = 5000;
  return s;
}

/** The same with a Watch of `n` guards. */
function watched(n: number, size = 200): GameState {
  const s = warren(size);
  s.rooms.watch = { size: 200 };
  s.crews.watch = n;
  return s;
}

describe('strength in parts', () => {
  it('the parts multiply to what one kobold adds to a raid', () => {
    const s = warren();
    s.legacy.relics = [1, 2];
    const each = (parts: [string, number][]) => parts.reduce((m, [, x]) => m * x, 1);
    expect(each(fighterParts(s, 'iron', true))).toBeCloseTo(bandMight(s, 1, gear({ iron: 1 }), 1) * raidBoost(s));
    expect(each(fighterParts(s, 'adamantite', false))).toBeCloseTo(bandMight(s, 1, gear({ adamantite: 1 }), 0) * raidBoost(s));
  });

  it('and to what one guard adds at home, with Watch drills', () => {
    const s = watched(1);
    s.gear.iron = 1;
    s.trained = 1;
    s.research.done.push('watch-drills');
    const parts = fighterParts(s, 'iron', true, true);
    expect(parts.map(([k]) => k)).toEqual(['iron gear', 'trained', 'on Watch']);
    expect(parts.reduce((m, [, x]) => m * x, 1)).toBeCloseTo(homeDefence(s, T0).watch);
  });
});

describe('the Watch keeps its gear', () => {
  it('raids get what is left after the guards take the best of the gear and training', () => {
    const s = watched(5);
    s.gear.adamantite = 3;
    s.gear.iron = 10;
    s.trained = 8;
    expect(spareForRaid(s)).toEqual({ gear: gear({ iron: 8 }), trained: 3, kept: 5 });
    s.idle = 20;
    expect(raidOdds(s, farm, 20).geared).toBe(8);
    const before = homeDefence(s, T0).watch;
    expect(sendRaid(s, farm.id, 20, T0)).toBe(true);
    expect(s.dragon.raid).toMatchObject({ geared: 8, gear: gear({ iron: 8 }), trained: 3 });
    expect([s.gear, s.trained]).toEqual([gear({ iron: 2, adamantite: 3 }), 5]);
    expect(homeDefence(s, T0).watch).toBeCloseTo(before);
  });

  it('with no Watch, everything can go', () => {
    const s = warren();
    s.gear.adamantite = 2;
    s.gear.iron = 4;
    s.trained = 3;
    expect(spareForRaid(s)).toEqual({ gear: gear({ iron: 4, adamantite: 2 }), trained: 3, kept: 0 });
  });
});

describe('mending', () => {
  it('a close fight damages more gear, a lost one more still, never over half', () => {
    const D = TUNING.gearDamage;
    expect(damageShare(1, true)).toBeCloseTo(D.base);
    expect(damageShare(2, true)).toBeCloseTo(D.base / 4);
    expect(damageShare(0.95, false)).toBeCloseTo(Math.min(D.most, (D.base / 0.95 ** 2) * C.lostFightLoss));
    expect(damageShare(0.3, false)).toBe(D.most);
  });

  it('a raid sets some gear aside; it still counts as owned but cannot go out again', () => {
    const s = warren(60);
    s.idle = 40;
    s.gear.iron = 40;
    s.dragon.size = 60;
    sendRaid(s, farm.id, 40, T0);
    // a middling fight
    s.dragon.raid!.odds = 1;
    s.dragon.raid!.chance = 1;
    const r = raidReturn(s, T0 + H, () => 0.5);
    const share = damageShare(1, true);
    expect(s.mending.sets.iron).toBe(Math.floor(40 * share + 0.5));
    expect(s.gear.iron + s.mending.sets.iron).toBe(40);
    expect(held(s, 'gear')).toBe(40);
    expect(spareForRaid(s).gear.iron).toBe(s.gear.iron);
    expect(s.dragon.lastRaid!.damaged).toBe(s.mending.sets.iron);
    expect(r.lines.join(' ')).toMatch(/sets of gear need mending/);
  });

  it('without a workshop nothing is set aside, since nobody could mend it', () => {
    const s = hatched(game(), 60);
    s.idle = 10;
    s.gear.adamantite = 10;
    sendRaid(s, farm.id, 10, T0);
    s.dragon.raid!.odds = 1;
    s.dragon.raid!.chance = 1;
    raidReturn(s, T0 + H, () => 0.5);
    expect([toMend(s), s.gear.adamantite]).toEqual([0, 10]);
  });

  it('makers mend first, best grade first, for no iron, even with war gear switched off', () => {
    const s = warren();
    setLineOn(s, 'gear', false);
    s.res.iron = 0;
    s.res.wood = 0;
    s.mending = { sets: gear({ iron: 2, adamantite: 1 }), work: 0 };
    const all = CR.mend * (CR.hours.adamantite + 2 * CR.hours.iron);
    expect(mendHours(s)).toBeCloseTo(all);
    craftStep(s, (CR.mend * CR.hours.adamantite) / 3 + 1e-9);
    expect([s.gear.adamantite, s.gear.iron, toMend(s)]).toEqual([1, 0, 2]);
    craftStep(s, all);
    expect([s.gear.adamantite, s.gear.iron, toMend(s), s.kits]).toEqual([1, 2, 0, 0]);
  });

  it('what is left of the hour after mending goes to the lines', () => {
    const s = warren();
    s.mending = { sets: gear({ iron: 1 }), work: 0 };
    craftStep(s, (CR.mend * CR.hours.iron + CR.hours.kits) / 3 + 1e-9);
    expect([s.gear.iron, s.kits]).toEqual([1, 1]);
  });

  it('damaged adamantite sets still count towards how many to swap', () => {
    const s = warren();
    s.legacy.relics = [TUNING.depths.adamantiteDepth];
    s.dragon.size = 1000;
    s.craft.dust.adamantite = 10;
    s.gear.iron = 1;
    s.gear.adamantite = CR.autoGear - 1;
    s.mending.sets.adamantite = 1;
    expect(nextJob(s, 'gear')).toBe(null);
  });

  it('damage and the mend under way survive a save, and an old save has none', () => {
    const s = warren();
    s.mending = { sets: gear({ iron: 4, adamantite: 2 }), work: 1.5 };
    const raw = JSON.parse(JSON.stringify(s));
    expect(normalize(raw, T0).mending).toEqual(s.mending);
    raw.mending = { gear: 4, runed: 2, work: 1.5 }; // as saved before the special metals
    expect(normalize(raw, T0).mending).toEqual(s.mending);
    delete raw.mending;
    expect(normalize(raw, T0).mending).toEqual({ sets: gear(), work: 0 });
  });
});

describe('defending the warren', () => {
  it('damages gear, and the trained who fall leave the trained count', () => {
    const s = watched(20);
    s.idle = 0;
    s.gear.iron = 20;
    s.trained = 20;
    s.dragon.restUntil = T0 + H;
    const attack = homeDefence(s, T0).total;
    // an even roll loses the fight, then ordinary dice for who falls
    let x = 0;
    const dice = () => (x++ ? (x * 0.618034) % 1 : 0.5);
    const o = defendHome(s, attack * 1.1, 'the deep', ['the dark'], T0, dice);
    expect(o.won).toBe(false);
    expect(o.guardsLost).toBeGreaterThan(0);
    expect(s.trained).toBeCloseTo(20 - o.guardsLost);
    expect(o.damaged).toBe(s.mending.sets.iron);
    expect(o.damaged).toBeGreaterThan(0);
    expect(s.gear.iron + s.mending.sets.iron + o.guardsLost).toBe(20);
  });
});

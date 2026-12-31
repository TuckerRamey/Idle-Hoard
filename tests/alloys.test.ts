import { describe, expect, it } from 'vitest';
import { dragonHeat, dustAt, fireBlocked, fireHolds, heatAt, hotEnough, recipeKnown, sizeFor } from '../src/game/alloys';
import { bringDust, craftStep, dustPocket, fireStep, lineStatus, metalNow, nextJob, raidDust, setLineOn } from '../src/game/craft';
import { TARGETS } from '../src/game/data';
import { capacity } from '../src/game/economy';
import { normalize } from '../src/game/save';
import type { GameState } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { game, gear, H, hatched, T0 } from './helpers';

const A = TUNING.alloys;
const place = (id: string) => TARGETS.find((t) => t.id === id)!;
const hold = place('dwarf-hold');

/** A warren that knows mithril, with makers, iron and wood, and every set in iron. */
function warren(size = 300, sets = 40): GameState {
  const s = hatched(game(), size);
  s.research.done.push('scientific-method', 'iron-sense', 'crafting-elder', 'raid-gear');
  s.crews.crafter = 3;
  s.crews.watch = 0;
  s.legacy.beaten.push('dwarf-hold');
  s.legacy.relics = [];
  s.kits = TUNING.craft.autoKits;
  s.craft.lines.gear = { ...s.craft.lines.gear, auto: false, keep: sets };
  s.gear.iron = sets;
  s.res.iron = capacity(s, 'iron');
  s.res.wood = capacity(s, 'wood');
  s.craft.reserve = 0;
  return s;
}

/** Iron and wood never run out. */
function work(s: GameState, hours: number) {
  for (let i = 0; i < hours; i++) {
    s.res.iron = 1e6;
    s.res.wood = 1e6;
    craftStep(s, 1);
  }
}

describe('heat', () => {
  it('is size × stage × kiln, so an adult with upgrades can do what an elder can', () => {
    expect(heatAt(100)).toBeCloseTo(500);
    expect(heatAt(200)).toBeCloseTo(1200);
    expect(heatAt(1000)).toBeCloseTo(10_000);
    expect(heatAt(900, 1.5)).toBeGreaterThan(heatAt(1000 - 1));
    const s = warren(200);
    const cold = dragonHeat(s);
    s.research.done.push('firebrick-lining');
    expect(dragonHeat(s)).toBeCloseTo(cold * 1.1);
  });

  it('sizeFor is the smallest dragon hot enough', () => {
    for (const m of ['mithril', 'adamantite'] as const)
      for (const kiln of [1, 1.1, 1.4]) {
        const n = sizeFor(m, kiln);
        expect(heatAt(n, kiln)).toBeGreaterThanOrEqual(A.metals[m].heat - 1e-6);
        expect(heatAt(n - 1, kiln)).toBeLessThan(A.metals[m].heat);
      }
    expect(sizeFor('mithril')).toBe(200);
    expect(sizeFor('adamantite')).toBe(350);
  });

  it('an egg makes none', () => {
    expect(dragonHeat(game())).toBe(0);
  });
});

describe('recipes', () => {
  it('mithril from the dwarf hold; adamantite from the relic of depth 2 or any deeper', () => {
    const s = game();
    expect([recipeKnown(s, 'mithril'), recipeKnown(s, 'adamantite')]).toEqual([false, false]);
    s.legacy.beaten.push('dwarf-hold');
    s.legacy.relics = [1];
    expect([recipeKnown(s, 'mithril'), recipeKnown(s, 'adamantite')]).toEqual([true, false]);
    s.legacy.relics = [3];
    expect(recipeKnown(s, 'adamantite')).toBe(true);
  });
});

describe('dust', () => {
  it('comes only from places strong enough, and only while it is wanted', () => {
    const s = warren();
    expect(raidDust(s, TARGETS[0]!)).toBe(null);
    expect(dustAt(place('walled-city'), 'adamantite')).toBe(true);
    expect(dustAt(hold, 'adamantite')).toBe(false);
    expect(bringDust(s, hold).join()).toContain('enough for 20 sets');
    expect(s.craft.dust.mithril).toBe(20);
    // wanted up to what's still to make and a pinch spare
    s.craft.dust.mithril = 50;
    expect(bringDust(s, hold)).toEqual([]);
    s.craft.dust.mithril = 0;
    setLineOn(s, 'gear', false);
    expect(bringDust(s, hold)).toEqual([]);
  });

  it('is for the best metal the dragon can heat', () => {
    const s = warren(300);
    s.legacy.relics = [2];
    expect(raidDust(s, place('walled-city'))).toBe('mithril');
    s.dragon.size = 350;
    expect(raidDust(s, place('walled-city'))).toBe('adamantite');
  });

  it('explorers find a pinch now and then, never before the recipe', () => {
    const s = warren();
    expect(dustPocket(s, () => A.pocket + 0.01)).toBe(null);
    expect(dustPocket(s, () => 0)).toContain('a pinch of mithril dust');
    expect(s.craft.dust.mithril).toBe(A.setsPerPinch);
    s.legacy.beaten = [];
    expect(dustPocket(s, () => 0)).toBe(null);
  });
});

describe('the pile', () => {
  it('is stacked, breathed on, and beaten into sets that take the place of iron ones', () => {
    const s = warren(300);
    s.craft.dust.mithril = 20;
    expect(nextJob(s, 'gear')).toEqual({ piece: 'mithril', step: 'stack' });
    work(s, 100);
    expect(s.craft.pile).toMatchObject({ metal: 'mithril', sets: 20, stage: 'stack' });
    expect(s.craft.dust.mithril).toBe(0);
    expect(lineStatus(s, 'gear').kind).toBe('fire');
    expect(fireStep(s, A.fireHours / 2, T0)).toEqual([]);
    expect(s.craft.pile!.stage).toBe('fire');
    expect(fireStep(s, A.fireHours / 2, T0).join()).toContain('mithril');
    expect(s.craft.pile!.stage).toBe('beat');
    work(s, 200);
    expect(s.gear).toEqual(gear({ iron: 20, mithril: 20 }));
    expect(s.craft.pile).toBe(null);
    expect(lineStatus(s, 'gear')).toEqual({ kind: 'metal', metal: 'mithril', short: 'dust' });
  });

  it('a set takes its stated hours, iron and wood in all', () => {
    const s = warren(300, 1);
    s.craft.dust.mithril = 1;
    s.res.iron = 1000;
    s.res.wood = 1000;
    const C = TUNING.craft;
    craftStep(s, (C.hours.mithril * A.stackShare) / 3 + 1e-9);
    expect(s.craft.pile?.sets).toBe(1);
    fireStep(s, A.fireHours, T0);
    craftStep(s, (C.hours.mithril * (1 - A.stackShare)) / 3 + 1e-9);
    expect(s.gear).toEqual(gear({ mithril: 1 }));
    expect([1000 - s.res.iron, 1000 - s.res.wood]).toEqual([C.cost.mithril.iron, C.cost.mithril.wood]);
  });

  it('holds what the dragon can heat', () => {
    const s = warren(200, 100);
    s.craft.dust.mithril = 100;
    work(s, 300);
    expect(s.craft.pile!.sets).toBe(fireHolds(200, 'mithril'));
  });

  it('a raid, a rest or hunger only pauses the fire', () => {
    const s = warren(300);
    s.craft.pile = { metal: 'mithril', sets: 30, stage: 'fire', fire: 0.5 };
    s.dragon.restUntil = T0 + H;
    expect(fireBlocked(s, T0)).toBe('resting');
    fireStep(s, 5, T0);
    expect(s.craft.pile).toMatchObject({ stage: 'fire', fire: 0.5 });
    fireStep(s, 0.5, T0 + H);
    expect(s.craft.pile.stage).toBe('beat');
  });

  it('metal left with no lesser set to swap makes a set outright, so it never holds up the next metal', () => {
    const s = warren(350);
    s.legacy.relics = [2];
    s.gear = gear({ adamantite: 40 });
    s.craft.pile = { metal: 'mithril', sets: 2, stage: 'beat', fire: 0 };
    work(s, 20);
    expect(s.craft.pile).toBe(null);
    expect(s.gear.mithril).toBe(2);
  });

  it('missing iron sets are made before anything is swapped', () => {
    const s = warren(300);
    s.gear.iron = 39;
    s.craft.dust.mithril = 20;
    expect(nextJob(s, 'gear')).toEqual({ piece: 'iron', step: 'make' });
  });

  it('too cold a dragon says so', () => {
    const s = warren(150);
    expect(hotEnough(s, 'mithril')).toBe(false);
    expect(metalNow(s)).toEqual({ metal: 'mithril', short: 'heat' });
  });
});

describe('saves', () => {
  it('keep the dust and the pile', () => {
    const s = warren();
    s.craft.dust.mithril = 12;
    s.craft.pile = { metal: 'mithril', sets: 7, stage: 'fire', fire: 0.25 };
    const b = normalize(JSON.parse(JSON.stringify(s)), T0);
    expect(b.craft).toEqual(s.craft);
  });

  it('runed gear from before is adamantite, at home and out raiding', () => {
    const s = warren();
    const raw = JSON.parse(JSON.stringify(s));
    raw.gear = 9;
    raw.runed = 4;
    delete raw.craft.dust;
    delete raw.craft.pile;
    const b = normalize(raw, T0);
    expect(b.gear).toEqual(gear({ iron: 9, adamantite: 4 }));
    expect([b.craft.dust, b.craft.pile]).toEqual([{ mithril: 0, adamantite: 0 }, null]);
    expect('runed' in b).toBe(false);
  });
});

// Dragon-taught research: one project for each form, in every run after it first appears.
import { describe, expect, it } from 'vitest';
import { arrivalBoost, chiefRate } from '../src/game/economy';
import { craftCost } from '../src/game/craft';
import { DRAGON_FORMS, JEWELLED } from '../src/game/forms';
import { newRun } from '../src/game/legacy';
import { tripHours } from '../src/game/raids';
import { inTree, openResearch, projectCost, RESEARCH, tierOf } from '../src/game/research';
import { normalize } from '../src/game/save';
import { TRUE_FORMS } from '../src/game/sites';
import { TARGETS } from '../src/game/data';
import { TUNING } from '../src/game/tuning';
import { game, T0 } from './helpers';

const DAY = 86_400_000;
const TAUGHT = RESEARCH.filter((p) => p.branch === 'dragon');
const METAL = new Set([...Object.keys(DRAGON_FORMS), JEWELLED.id]);

describe('Dragon-taught research', () => {
  it('has one project for each form, at the agreed tier, outside the starting tree', () => {
    expect(TAUGHT.length).toBe(15);
    const forms = [...Object.keys(DRAGON_FORMS), JEWELLED.id, ...TRUE_FORMS.map((f) => f.id)];
    expect(new Set(TAUGHT.map((p) => p.taughtBy))).toEqual(new Set(forms));
    const locked = new Set(['magma', 'ember-king', 'storm', 'cloud']);
    for (const p of TAUGHT) {
      expect(p.start).toBeFalsy();
      expect(tierOf(p), p.id).toBe(METAL.has(p.taughtBy!) ? 4 : locked.has(p.taughtBy!) ? 7 : 6);
      expect(projectCost(game(), p).points).toBeCloseTo(p.points * TUNING.tierCostRise ** (tierOf(p) - 1));
    }
  });

  it('a form seen this run teaches nothing until the next warren', () => {
    const s = game();
    openResearch(s);
    const coin = TAUGHT.find((p) => p.taughtBy === 'copper')!;
    s.legacy.bestiary.push('copper');
    expect(inTree(s, coin)).toBe(false);
    const next = newRun(s, T0 + DAY);
    openResearch(next);
    expect(inTree(next, coin)).toBe(true);
    expect(TAUGHT.filter((p) => inTree(next, p)).map((p) => p.id)).toEqual(['coin-sniffing']);
  });

  it('older saves count every form already in the bestiary', () => {
    const s = game();
    s.legacy.bestiary.push('silver', 'storm');
    const raw = JSON.parse(JSON.stringify(s));
    delete raw.legacy.taught;
    expect(normalize(raw, T0).legacy.taught).toEqual(['silver', 'storm']);
  });

  it('its effects reach the game', () => {
    const s = game();
    openResearch(s);
    const before = { arrive: arrivalBoost(s), iron: craftCost('gear', s).iron, trip: tripHours(s, TARGETS[0]!), copper: chiefRate(s) };
    expect(before.copper).toBeGreaterThan(0);
    s.research.done.push('sweet-talk', 'sunforge', 'thunder-drums', 'coin-sniffing');
    expect(arrivalBoost(s)).toBeCloseTo(before.arrive * 1.15);
    expect(craftCost('gear', s).iron).toBeLessThan(before.iron);
    expect(tripHours(s, TARGETS[0]!)).toBeCloseTo(before.trip * 0.85);
    expect(chiefRate(s)).toBeCloseTo(before.copper * 1.25);
  });
});

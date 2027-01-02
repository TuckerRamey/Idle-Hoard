import { describe, expect, it } from 'vitest';
import { bandOf, depthRooms, stairCost } from '../src/game/depths';
import { moveDown } from '../src/game/descend';
import { assign, roomMult } from '../src/game/economy';
import { roomUnlocked, subSpace } from '../src/game/rooms';
import { newRunInDepths } from '../src/game/legacy';
import { flooded, lightFactor, litShare, oilMade, oilNeed, oilStep } from '../src/game/light';
import { effects, inTree, mult, researchDef, unlocked } from '../src/game/research';
import { normalize } from '../src/game/save';
import { TUNING } from '../src/game/tuning';
import type { GameState } from '../src/game/state';
import { game, T0, finishLayer } from './helpers';

const DAY = 86_400_000;
const D = TUNING.depths;

function deep(depth = 1): GameState {
  const s = newRunInDepths(game(), T0 + DAY, depth);
  // room for everyone the tests put to work
  for (const id in s.rooms) if (s.rooms[id]!.size < 1000 && id !== 'brood' && id !== 'pumps') s.rooms[id]!.size = 1000;
  s.chief = { name: 'Snik', since: T0, perks: [], offer: [] };
  s.dragon.hatched = true;
  return s;
}

describe('bands', () => {
  it('every three depths is a new band, round again after the magma roots', () => {
    expect([1, 3, 4, 6, 7, 9, 10, 12, 13].map(bandOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 0]);
  });

  it('each band swaps in its own rooms, and only there', () => {
    expect(depthRooms(1)).toEqual(['mushroom-farm', 'pens', 'spore-cellar', 'quarry', 'expedition', 'brood']);
    expect(depthRooms(4)).toEqual(['fields', 'fish-weirs', 'grove', 'pumps', 'expedition', 'brood']);
    expect(depthRooms(7)).toEqual(['fields', 'pens', 'grove', 'salvage-pits', 'expedition', 'brood']);
    expect(depthRooms(10)).toEqual(['fields', 'pens', 'heat-forge', 'ash-pits', 'expedition', 'brood']);
    const s = deep(1);
    for (const id of depthRooms(1)) expect(s.rooms[id]).toBeDefined();
    expect(s.rooms['mushroom-farm']!.size).toBeGreaterThanOrEqual(D.fieldsStart);
    expect(roomUnlocked(s, 'mushroom-farm')).toBe(true);
    expect(roomUnlocked(s, 'fish-weirs')).toBe(false);
    expect(roomUnlocked(game(), 'mushroom-farm')).toBe(false);
  });

  it("the buried city's brood room has twice the den's space", () => {
    const city = newRunInDepths(game(), T0, 7);
    const top = newRunInDepths(game(), T0, 1);
    city.rooms.den!.size = top.rooms.den!.size = 200;
    expect(subSpace(top, 'den')).toBe(20);
    expect(subSpace(city, 'den')).toBe(20 * D.cityBrood);
  });

  it('moving down into a new band settles its rooms', () => {
    const s = deep(3);
    s.dragon.size = 10_000;
    finishLayer(s);
    const lines = moveDown(s, T0 + DAY);
    expect(s.legacy.depth).toBe(4);
    expect(s.rooms.pumps).toBeDefined();
    expect(s.rooms['mushroom-farm']).toBeUndefined();
    expect(lines.join()).toContain('sunless sea');
  });
});

describe('light', () => {
  it('workers burn oil, herders render it, and oil in store keeps everything lit', () => {
    const s = deep(1);
    s.idle = 100;
    assign(s, 'mushroom-farm', 20);
    assign(s, 'quarry', 10);
    expect(oilNeed(s)).toBeCloseTo(30 * D.oilPerWorker);
    expect(oilMade(s)).toBe(0);
    s.oil = 1;
    expect(litShare(s)).toBe(1);
    oilStep(s, 1);
    expect(s.oil).toBe(0);
    expect(litShare(s)).toBe(0);
    expect(lightFactor(s, 'quarry')).toBeCloseTo(D.dark);
    assign(s, 'pens', 1); // renders 1 an hour, against 3.1 burned
    expect(litShare(s)).toBeCloseTo(D.oilPerHerder / oilNeed(s));
    assign(s, 'pens', 5);
    expect(litShare(s)).toBe(1);
    oilStep(s, 1000);
    expect(s.oil).toBe(D.oilCap);
  });

  it('dark rooms work at half', () => {
    const s = deep(1);
    s.idle = 50;
    assign(s, 'quarry', 10);
    s.oil = 100;
    const lit = roomMult(s, 'quarry');
    s.oil = 0;
    expect(roomMult(s, 'quarry')).toBeCloseTo(lit * D.dark);
  });

  it('glowmoss lights field workers and those beside them; Darksight needs less', () => {
    const s = deep(1);
    s.idle = 100;
    assign(s, 'mushroom-farm', 10);
    assign(s, 'quarry', 40);
    s.research.done.push('glowmoss');
    expect(oilNeed(s)).toBeCloseTo((50 - 10 * D.glowLights) * D.oilPerWorker);
    s.legacy.bloodline.darksight = 3;
    expect(oilNeed(s)).toBeCloseTo((50 - 10 * D.glowLights) * D.oilPerWorker * (1 - D.darksightLight[2]!));
  });

  it('the magma roots burn more oil', () => {
    const s = deep(10);
    s.idle = 50;
    assign(s, 'ash-pits', 10);
    expect(oilNeed(s)).toBeCloseTo(10 * D.oilPerWorker * D.magmaOil);
  });

  it('the sunless sea floods every room but the pumps until enough pumpers work them', () => {
    const s = deep(4);
    s.idle = 50;
    s.oil = 100;
    expect(s.rooms.pumps!.size).toBe(D.pumpers * TUNING.pacesPerWorker);
    expect(flooded(s)).toBe(true);
    expect(lightFactor(s, 'grove')).toBeCloseTo(D.flooded);
    expect(lightFactor(s, 'pumps')).toBe(1);
    assign(s, 'pumps', D.pumpers);
    expect(flooded(s)).toBe(false);
    expect(lightFactor(s, 'grove')).toBe(1);
    expect(flooded(deep(1))).toBe(false);
  });

  it('nothing changes on the surface', () => {
    const s = game();
    expect([oilNeed(s), oilMade(s), litShare(s), lightFactor(s, 'quarry')]).toEqual([0, 0, 1, 1]);
  });

  it('saves keep the oil', () => {
    const s = deep(1);
    s.oil = 123;
    expect(normalize(JSON.parse(JSON.stringify(s)), T0).oil).toBe(123);
    const old = JSON.parse(JSON.stringify(game()));
    delete old.oil;
    expect(normalize(old, T0).oil).toBe(0);
  });
});

describe('research in the Depths', () => {
  it('some projects do something else down there', () => {
    const s = deep(1);
    s.research.done.push('sky-reading', 'thunder-drums', 'deep-expeditions');
    const deepFx = effects(s);
    expect(deepFx).toContainEqual({ kind: 'raidTrip', mult: 0.7 });
    expect(deepFx).toContainEqual({ kind: 'danger', mult: 0.75 });
    const up = game();
    up.research.done.push('sky-reading', 'thunder-drums', 'deep-expeditions');
    expect(effects(up)).toEqual(['sky-reading', 'thunder-drums', 'deep-expeditions'].flatMap((id) => researchDef(id)!.effects));
  });

  it('deep expeditions are how the Depths are anyway', () => {
    expect(unlocked(deep(1), 'deep')).toBe(true);
  });

  it('three projects are only in the tree down there', () => {
    for (const id of ['brood-keeping', 'clear-oil', 'echo-sounding']) {
      expect(inTree(deep(1), researchDef(id)!)).toBe(true);
      expect(inTree(game(), researchDef(id)!)).toBe(false);
    }
  });

  it('clear oil and echo-sounding do what they say', () => {
    const s = deep(2);
    const cost = stairCost(s);
    s.research.done.push('clear-oil', 'echo-sounding', 'brood-keeping');
    expect(mult(s, 'oil')).toBe(1.5);
    expect(mult(s, 'arrivals')).toBeCloseTo(1.3);
    expect(stairCost(s)).toBeCloseTo(cost * 0.75);
  });
});

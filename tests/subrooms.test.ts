// Subrooms and dig crews (T, 6 Dec; built 9 Dec): a subroom sits inside its
// parent, takes no slot and works in the parent's spots; a dig crew only digs.
import { describe, expect, it } from 'vitest';
import { assign, assignDig, digRate, subOutOfRoom } from '../src/game/economy';
import {
  buildSubroom,
  digKey,
  fits,
  freeSlots,
  parentOf,
  population,
  slotRooms,
  spare,
  subBlocked,
  subChoices,
  subCost,
  subroomIn,
  subRooms,
  working,
} from '../src/game/rooms';
import { tick } from '../src/game/tick';
import { swapRoom } from '../src/game/room-actions';
import { deserialize, serialize } from '../src/game/save';
import { TUNING } from '../src/game/tuning';
import type { GameState } from '../src/game/state';
import { game, T0 } from './helpers';

const reload = (s: GameState) => deserialize(serialize(s, T0), T0);
const rich = (s: GameState) => {
  s.res.wood = s.res.stone = 10_000;
  s.res.greens = 1e6;
  return s;
};

describe('subrooms', () => {
  it('a kitchen goes in the moss fields: no slot, the plain fit-out, and the fields work on meanwhile', () => {
    const s = rich(game());
    s.research.done.push('proper-kitchen');
    // a subroom opens once its parent fits subroomSpots workers
    expect(subChoices(s, 'fields')).toEqual([]);
    s.rooms.fields!.size = 1_000;
    expect(subChoices(s, 'fields').map((r) => r.id)).toEqual(['kitchen']);
    expect(parentOf(s, 'kitchen')).toBe('fields');
    expect(buildSubroom(s, 'kitchen', T0)).toMatch(/kitchen in the moss fields/);
    expect(s.res.wood).toBe(10_000 - subCost().wood);
    expect(slotRooms(s)).toHaveLength(5);
    expect(freeSlots(s)).toBe(0);
    expect(subRooms(s).map((r) => r.id)).toEqual(['kitchen']);
    expect(subroomIn(s, 'fields')?.id).toBe('kitchen');
    // one per parent, once
    expect(subBlocked(s, 'kitchen')).toMatch(/already/);
    s.rooms.fields!.size = 100;
    s.crews.fields = 10;
    s.idle = 4;
    assign(s, 'kitchen', 4);
    // being fitted out: the cooks wait and take no spots
    expect(working(s, 'fields')).toBe(10);
    expect(working(s, 'kitchen')).toBe(0);
    tick(s, 2 * 3600, T0);
    expect(s.rooms.kitchen!.refit).toBeUndefined();
    // (the spare field workers dug a little while the clock ran)
    s.rooms.fields!.size = 100;
    // now the cooks take 4 of the fields' 10 spots, and 4 field workers dig instead
    expect(working(s, 'kitchen')).toBe(4);
    expect(fits(s, 'fields')).toBe(6);
    expect(working(s, 'fields')).toBe(6);
    expect(spare(s, 'fields')).toBe(4);
  });

  it("a subroom fills only as far as its parent's spots, and its cap", () => {
    const s = rich(game());
    s.research.done.push('proper-kitchen');
    s.rooms.fields!.size = 1_000;
    buildSubroom(s, 'kitchen', T0);
    delete s.rooms.kitchen!.refit;
    s.rooms.fields!.size = 80;
    s.idle = 40;
    expect(assign(s, 'kitchen', 40)).toBe(8);
    expect(subOutOfRoom(s, 'kitchen')).toBe(true);
    s.rooms.fields!.size = 1_000;
    expect(assign(s, 'kitchen', 40)).toBe(15 - 8);
    expect(subOutOfRoom(s, 'kitchen')).toBe(false);
    // its kobolds never dig: the parent's spare kobolds dig the whole room
    expect(spare(s, 'kitchen')).toBe(0);
  });

  it('the nursery sits in the den and takes no beds', () => {
    const s = rich(game());
    // no research: it opens once the warren lays eggs, at clutchAt kobolds
    expect(subChoices(s, 'den').map((r) => r.id)).toEqual([]);
    s.rooms.den!.size = 2_000;
    s.idle = TUNING.newRooms.clutchAt;
    const r = tick(s, 60, T0);
    expect(s.clutch).toBe(true);
    expect(r.events.some((e) => /clutch in the den/.test(e))).toBe(true);
    expect(subChoices(s, 'den').map((r) => r.id)).toEqual(['nursery']);
    s.rooms.den!.size = 2_000;
    const before = JSON.stringify(s.rooms.den);
    buildSubroom(s, 'nursery', T0);
    expect(JSON.stringify(s.rooms.den)).toBe(before);
    s.rooms.den!.size = 300;
    expect(fits(s, 'nursery')).toBe(300 / TUNING.pacesPerWorker);
  });

  it('swapping the parent out takes the subroom with it, and its kobolds go idle', () => {
    const s = rich(game());
    s.research.done.push('war-drums');
    s.dragon.wins['market-town'] = 1;
    s.rooms.pens!.size = 1_000;
    buildSubroom(s, 'training-pit', T0);
    s.crews['training-pit'] = 3;
    s.idle = 0;
    expect(swapRoom(s, 'pens', 'trading-post', T0)).toMatch(/training pit inside it went too/);
    expect(s.rooms['training-pit']).toBeUndefined();
    expect(s.crews['training-pit']).toBeUndefined();
    expect(s.idle).toBe(3);
  });

  it('a subroom needs its parent: the archive waits for the lab', () => {
    const s = rich(game());
    s.research.done.push('lab-notebooks');
    expect(subBlocked(s, 'archive')).toMatch(/needs a lab/);
    s.research.done.push('scientific-method');
    expect(subBlocked(s, 'archive')).toMatch(/the laboratory fitting 100 workers/);
    s.rooms.lab!.size = 1_000;
    expect(subBlocked(s, 'archive')).toBeNull();
  });

  it('an old save: full rooms become subrooms, freeing their slots; without a parent they are refunded', () => {
    const s = rich(game());
    const old = JSON.parse(serialize(s, T0));
    // before subrooms: a kitchen and an archive in slots of their own, the archive with no lab
    old.state.research.done.push('proper-kitchen', 'lab-notebooks');
    delete old.state.rooms.expedition;
    delete old.state.rooms.grove;
    old.state.rooms.kitchen = { size: 400, deep: 1 };
    old.state.rooms.archive = { size: 200 };
    old.state.rooms.fields.size = 60;
    delete old.state.rooms.lab;
    old.state.crews = { kitchen: 12, archive: 5 };
    old.state.idle = 0;
    const back = deserialize(JSON.stringify(old), T0);
    expect(back.rooms.kitchen).toEqual({ size: 0 });
    expect(slotRooms(back).map((r) => r.id)).toEqual(['fields', 'pens', 'quarry']);
    // the fields fit 6: the other 6 cooks go idle, and so do the scribes, whose archive is refunded
    expect(back.crews.kitchen).toBe(6);
    expect(back.rooms.archive).toBeUndefined();
    expect(back.crews.archive).toBeUndefined();
    expect(back.idle).toBe(6 + 5);
    expect(back.res.wood).toBe(10_000 + subCost().wood);
  });
});

describe('dig crews', () => {
  it('dig even while there are spots free, count as kobolds, and survive a save', () => {
    const s = rich(game());
    s.rooms.quarry!.size = 200;
    s.idle = 5;
    const pop = population(s);
    expect(digRate(s, 'quarry')).toBe(0);
    expect(assignDig(s, 'quarry', 3)).toBe(3);
    expect(s.crews[digKey('quarry')]).toBe(3);
    expect(population(s)).toBe(pop);
    expect(working(s, 'quarry')).toBe(0);
    expect(spare(s, 'quarry')).toBe(3);
    expect(digRate(s, 'quarry')).toBeGreaterThan(0);
    const back = reload(s);
    expect(back.crews[digKey('quarry')]).toBe(3);
    expect(assignDig(s, 'quarry', -5)).toBe(-3);
    expect(s.crews[digKey('quarry')]).toBeUndefined();
    expect(s.idle).toBe(5);
  });

  it('the lair, the den and subrooms have none', () => {
    const s = rich(game());
    s.idle = 5;
    expect(assignDig(s, 'lair', 1)).toBe(0);
    expect(assignDig(s, 'den', 1)).toBe(0);
    s.research.done.push('proper-kitchen');
    s.rooms.fields!.size = 1_000;
    buildSubroom(s, 'kitchen', T0);
    expect(s.rooms.kitchen).toBeDefined();
    expect(assignDig(s, 'kitchen', 1)).toBe(0);
  });

  it('a dig crew moves with its room when it is swapped', () => {
    const s = rich(game());
    s.dragon.wins['market-town'] = 1;
    s.idle = 2;
    assignDig(s, 'expedition', 2);
    swapRoom(s, 'expedition', 'trading-post', T0);
    expect(s.crews[digKey('trading-post')]).toBe(2);
    expect(s.crews[digKey('expedition')]).toBeUndefined();
  });
});

describe('subrooms open when they pay (T, 9 Dec)', () => {
  it('an old save with a nursery, or a big warren, has had its clutch; a small new one has not', () => {
    const small = JSON.parse(serialize(game(), T0));
    delete small.state.clutch;
    expect(deserialize(JSON.stringify(small), T0).clutch).toBe(false);
    const withNursery = JSON.parse(serialize(game(), T0));
    delete withNursery.state.clutch;
    withNursery.state.rooms.nursery = { size: 0 };
    expect(deserialize(JSON.stringify(withNursery), T0).clutch).toBe(true);
    const big = JSON.parse(serialize(game(), T0));
    delete big.state.clutch;
    big.state.idle = 60;
    big.state.crews = { fields: 40 };
    expect(deserialize(JSON.stringify(big), T0).clutch).toBe(true);
  });

  it('the dwarf forge waits for its win and a quarry that fits 100', () => {
    const s = rich(game());
    s.dragon.wins['dwarf-hold'] = 1;
    expect(subBlocked(s, 'dwarf-forge')).toMatch(/fitting 100 workers/);
    s.rooms.quarry!.size = 1_000;
    expect(subBlocked(s, 'dwarf-forge')).toBeNull();
  });
});

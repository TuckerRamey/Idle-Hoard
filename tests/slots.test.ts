// Room slots, building and swapping, and the rooms that open later (plan 2b).
import { describe, expect, it } from 'vitest';
import { arrivalBoost, assign, eatPerKobold, roomMult, tick, working } from '../src/game/economy';
import { pointsForNext } from '../src/game/expeditions';
import { craftCost } from '../src/game/craft';
import { raidPower, sendRaid, tripHours } from '../src/game/raids';
import { buildRoom, changeBlocked, freeSlots, roomChoices, setTrade, slotCount, slotRooms, swapRoom } from '../src/game/rooms';
import { deserialize, serialize } from '../src/game/save';
import { targetDef } from '../src/game/data';
import { roomOpen } from '../src/game/named';
import { TUNING } from '../src/game/tuning';
import type { GameState } from '../src/game/state';
import { game, H, hatched, T0 } from './helpers';

const rich = (s: GameState) => {
  s.res.wood = s.res.stone = 10_000;
  s.res.greens = 1e6;
  return s;
};

/** Put a room in place, already refitted, with `n` kobolds working it. */
function withRoom(s: GameState, id: string, n: number, from = 'expedition') {
  if (!s.research.done.includes('proper-kitchen')) s.research.done.push('proper-kitchen', 'lab-notebooks', 'bunk-beds', 'storytelling', 'seam-reading', 'war-drums');
  for (const w of ['market-town', 'dwarf-hold', 'wizard-tower', 'walled-city']) s.dragon.wins[w] = 1;
  rich(s);
  expect(swapRoom(s, from, id, s.lastTick)).not.toBeNull();
  delete s.rooms[id].refit;
  s.rooms[id].size = 1_000;
  s.idle += n;
  assign(s, id, n);
  return s;
}

describe('room slots', () => {
  it('a warren starts with its 5 work rooms in 5 slots, and nothing to build', () => {
    const s = game();
    expect(slotRooms(s).map((r) => r.id)).toEqual(['fields', 'pens', 'grove', 'quarry', 'expedition']);
    expect(slotCount(s)).toBe(5);
    expect(freeSlots(s)).toBe(0);
    expect(roomChoices(s)).toEqual([]);
  });

  it('Wide halls and the dwarf masons each add a slot, up to 8', () => {
    const s = game();
    s.research.done.push('wide-halls');
    expect(slotCount(s)).toBe(6);
    s.dragon.wins['dwarf-hold'] = 1;
    expect(slotCount(s)).toBe(7);
    expect(slotCount(s)).toBeLessThanOrEqual(TUNING.slots.max);
  });

  it('a free slot takes a new room, which costs a refit and waits 12 hours', () => {
    const s = rich(game());
    s.research.done.push('wide-halls', 'proper-kitchen');
    expect(changeBlocked(s, 'kitchen')).toBeNull();
    expect(buildRoom(s, 'kitchen', T0)).toMatch(/kitchen/);
    expect(s.res.wood).toBe(10_000 - TUNING.slots.refit.wood);
    expect(freeSlots(s)).toBe(0);
    expect(roomOpen(s, 'kitchen')).toBe(true);
    s.idle = 3;
    assign(s, 'kitchen', 3);
    expect(working(s, 'kitchen')).toBe(0);
    tick(s, 13 * 3600, T0);
    expect(s.rooms.kitchen.refit).toBeUndefined();
    expect(working(s, 'kitchen')).toBe(3);
    // and it can't be built twice
    expect(changeBlocked(s, 'kitchen')).toMatch(/already/);
  });

  it('swapping keeps the size and the crowd, sends the elder back to the crowd, and frees the old kind', () => {
    const s = rich(game());
    s.research.done.push('proper-kitchen');
    s.rooms.expedition.size = 200;
    s.crews.expedition = 4;
    s.named.push({ id: 1, name: 'Vex', room: 'expedition', since: T0, elderSince: T0, hat: 0, history: [], perks: [], offer: [] } as never);
    expect(swapRoom(s, 'expedition', 'kitchen', T0)).toMatch(/Vex/);
    expect(s.rooms.expedition).toBeUndefined();
    expect(s.rooms.kitchen.size).toBe(200);
    expect(s.crews.kitchen).toBe(5);
    expect(s.named).toHaveLength(0);
    expect(roomOpen(s, 'expedition')).toBe(false);
    expect(roomChoices(s).map((r) => r.id)).toContain('expedition');
  });

  it('a swapped-out room stays gone through a save, and an old save keeps its 5', () => {
    const s = rich(game());
    s.research.done.push('proper-kitchen');
    swapRoom(s, 'expedition', 'kitchen', T0);
    const back = deserialize(serialize(s, T0), T0);
    expect(slotRooms(back).map((r) => r.id)).toEqual(['fields', 'pens', 'grove', 'quarry', 'kitchen']);
    expect(back.rooms.kitchen.refit).toBe(s.rooms.kitchen.refit);
    const old = JSON.parse(serialize(game(), T0));
    delete old.state.trained;
    for (const id of ['lab', 'shrine']) delete old.state.rooms[id];
    const loaded = deserialize(JSON.stringify(old), T0);
    expect(slotRooms(loaded)).toHaveLength(5);
    expect(loaded.rooms.lab).toBeDefined();
    expect(loaded.trained).toBe(0);
  });
});

describe('the rooms that open later', () => {
  it('the kitchen: 1% less eaten per cook, up to 25%', () => {
    const s = game();
    const plain = eatPerKobold(s);
    withRoom(s, 'kitchen', 10);
    expect(eatPerKobold(s)).toBeCloseTo(plain * 0.9);
    s.idle = 30;
    assign(s, 'kitchen', 30);
    expect(eatPerKobold(s)).toBeCloseTo(plain * 0.75);
  });

  it('the nursery, the archive and the scrying pool', () => {
    const s = game();
    s.research.done.push('proper-kitchen', 'lab-notebooks', 'bunk-beds', 'storytelling', 'seam-reading', 'war-drums');
    const a = arrivalBoost(s);
    const lab = roomMult(s, 'lab');
    const next = pointsForNext(s);
    withRoom(s, 'nursery', 10, 'expedition');
    withRoom(s, 'archive', 10, 'grove');
    withRoom(s, 'scrying-pool', 10, 'quarry');
    expect(arrivalBoost(s)).toBeCloseTo(a * 1.2);
    expect(roomMult(s, 'lab')).toBeCloseTo(lab * 1.1);
    expect(pointsForNext(s)).toBeCloseTo(next / 1.5);
  });

  it('the dwarf forge and the war camp', () => {
    const s = hatched(game(), 100);
    const iron = craftCost('gear', s).iron;
    const trip = tripHours(s, targetDef('village')!);
    withRoom(s, 'dwarf-forge', 10, 'expedition');
    withRoom(s, 'war-camp', 10, 'grove');
    expect(craftCost('gear', s).iron).toBe(Math.ceil(TUNING.gearCost.iron * 0.8));
    expect(craftCost('gear', s).iron).toBeLessThanOrEqual(iron);
    expect(tripHours(s, targetDef('village')!)).toBeCloseTo(trip * 0.75);
  });

  it('the gem cutters turn stone and copper into quartz and amber', () => {
    const s = withRoom(game(), 'gem-cutters', 10);
    s.res.copper = 10_000;
    tick(s, 10 * 3600, T0);
    const n = (s.gems.quartz ?? 0) + (s.gems.amber ?? 0);
    expect(n).toBeGreaterThanOrEqual(19);
    expect(n).toBeLessThanOrEqual(20);
    expect(s.res.copper).toBeLessThan(10_000 - 19 * 50 + 1e-6 + 10 * 660 + 1);
  });

  it('the trading post swaps a surplus 3 for 1', () => {
    const s = withRoom(game(), 'trading-post', 2);
    expect(setTrade(s, 'greens', 'stone')).toBe(true);
    s.res.stone = 0;
    s.res.greens = 1e6;
    tick(s, 3600, T0);
    expect(s.res.stone).toBeGreaterThan(55);
    expect(s.res.stone).toBeLessThanOrEqual(60 + 1e-6 + 30); // quarriers add a little
  });

  it('the training pit: a day there and a raider fights at +1', () => {
    const s = hatched(withRoom(game(), 'training-pit', 10), 100);
    tick(s, 24 * 3600, T0);
    expect(s.trained).toBeGreaterThan(9);
    s.trained = 10;
    // +1 each: as much again as 10 plain kobolds add, through the same multipliers
    const plain10 = raidPower(s, 10, 0, 0) - raidPower(s, 0, 0, 0);
    expect(raidPower(s, 10, 0, 10) - raidPower(s, 10, 0, 0)).toBeCloseTo(plain10 * TUNING.newRooms.trainedPower / TUNING.koboldPower);
    s.idle += 10;
    expect(sendRaid(s, 'farmstead', 10, s.lastTick + H)).toBe(true);
    expect(s.dragon.raid?.trained).toBe(10);
  });
});

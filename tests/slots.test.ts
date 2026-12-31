// Room slots, building and swapping, and the rooms that open later (plan 2b).
import { describe, expect, it } from 'vitest';
import { arrivalBoost, assign, digCost, eatPerKobold, roomMult } from '../src/game/economy';
import { buildSubroom, freeSlots, parentOf, refitCost, roomChoices, setTrade, slotCount, slotRooms, working } from '../src/game/rooms';
import { tick } from '../src/game/tick';
import { pointsForNext } from '../src/game/expeditions';
import { craftCost } from '../src/game/craft';
import { raidPower, sendRaid, tripHours } from '../src/game/raids';
import { buildRoom, changeBlocked, swapRoom } from '../src/game/room-actions';
import { deserialize, serialize } from '../src/game/save';
import { roomDef, targetDef } from '../src/game/data';
import { roomOpen } from '../src/game/named';
import { TUNING } from '../src/game/tuning';
import type { GameState } from '../src/game/state';
import { gear, game, H, hatched, T0 } from './helpers';

const reload = (s: GameState) => deserialize(serialize(s, T0), T0);

const rich = (s: GameState) => {
  s.res.wood = s.res.stone = 10_000;
  s.res.greens = 1e6;
  return s;
};

/** Put a room in place, already refitted, with `n` kobolds working it. A subroom goes in its parent, dug to 1,000 paces. */
function withRoom(s: GameState, id: string, n: number, from = 'expedition') {
  if (!s.research.done.includes('proper-kitchen'))
    s.research.done.push('proper-kitchen', 'lab-notebooks', 'bunk-beds', 'storytelling', 'seam-reading', 'war-drums');
  for (const w of ['market-town', 'dwarf-hold', 'wizard-tower', 'walled-city']) s.dragon.wins[w] = 1;
  rich(s);
  const def = roomDef(id)!;
  if (def.parent) {
    const p = roomDef(parentOf(s, id))!;
    if (p.requires && !s.research.done.includes(p.requires)) s.research.done.push(p.requires);
    // big enough for the subroom to open (subroomSpots), and the warren has laid eggs (the nursery)
    s.rooms[p.id]!.size = 1_000;
    s.clutch = true;
    expect(buildSubroom(s, id, s.lastTick)).not.toBeNull();
  } else {
    expect(swapRoom(s, from, id, s.lastTick)).not.toBeNull();
    s.rooms[id]!.size = 1_000;
  }
  delete s.rooms[id]!.refit;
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

  it('Wide halls and the dwarf masons each add a shallow room', () => {
    const s = game();
    s.research.done.push('wide-halls');
    expect(slotCount(s)).toBe(6);
    s.dragon.wins['dwarf-hold'] = 1;
    expect(slotCount(s)).toBe(7);
  });

  it('there is no cap: each room past the shallow ones is a step deeper, dearer to fit out and to dig', () => {
    const s = rich(game());
    s.res.wood = s.res.stone = 1e6;
    s.dragon.wins['market-town'] = s.dragon.wins['walled-city'] = 1;
    const S = TUNING.slots;
    expect(refitCost(s)).toEqual({ wood: S.refit.wood * S.deepRefit, stone: S.refit.stone * S.deepRefit });
    const plain = digCost(s, 200, 'grove').wood;
    for (const id of ['trading-post', 'war-camp']) expect(buildRoom(s, id, T0)).toBeTruthy();
    expect(slotRooms(s)).toHaveLength(7);
    expect(s.rooms['trading-post']!.deep).toBe(1);
    expect(s.rooms['war-camp']!.deep).toBe(2);
    expect(digCost(s, 200, 'trading-post').wood).toBeCloseTo(plain * S.deepDig);
    expect(digCost(s, 200, 'war-camp').wood).toBeCloseTo(plain * S.deepDig ** 2);
    expect(refitCost(s).wood).toBe(Math.round(S.refit.wood * S.deepRefit ** 3));
    // a swap reuses a room already dug: the plain refit, and it keeps the depth
    expect(refitCost(s, true)).toEqual(S.refit);
    // Wide halls takes a step off every deep room
    s.research.done.push('wide-halls');
    expect(digCost(s, 200, 'trading-post').wood).toBeCloseTo(plain);
    expect(digCost(s, 200, 'war-camp').wood).toBeCloseTo(plain * S.deepDig);
    expect(reload(s).rooms['war-camp']!.deep).toBe(2);
  });

  it('a shallow place takes a new room, which costs a refit and waits an hour', () => {
    const s = rich(game());
    s.research.done.push('wide-halls');
    s.dragon.wins['market-town'] = 1;
    expect(changeBlocked(s, 'trading-post')).toBeNull();
    expect(buildRoom(s, 'trading-post', T0)).toMatch(/trading post/);
    expect(s.res.wood).toBe(10_000 - TUNING.slots.refit.wood);
    expect(freeSlots(s)).toBe(0);
    expect(roomOpen(s, 'trading-post')).toBe(true);
    s.idle = 3;
    assign(s, 'trading-post', 3);
    expect(working(s, 'trading-post')).toBe(0);
    tick(s, 13 * 3600, T0);
    expect(s.rooms['trading-post']!.refit).toBeUndefined();
    expect(working(s, 'trading-post')).toBe(3);
    // and it can't be built twice
    expect(changeBlocked(s, 'trading-post')).toMatch(/already/);
  });

  it('swapping keeps the size and the crowd, sends the elder back to the crowd, and frees the old kind', () => {
    const s = rich(game());
    s.dragon.wins['market-town'] = 1;
    s.rooms.expedition!.size = 200;
    s.crews.expedition = 4;
    s.named.push({ id: 1, name: 'Vex', room: 'expedition', since: T0, elderSince: T0, hat: 0, history: [], perks: [], offer: [] } as never);
    expect(swapRoom(s, 'expedition', 'trading-post', T0)).toMatch(/Vex/);
    expect(s.rooms.expedition).toBeUndefined();
    expect(s.rooms['trading-post']!.size).toBe(200);
    expect(s.crews['trading-post']).toBe(5);
    expect(s.named).toHaveLength(0);
    expect(roomOpen(s, 'expedition')).toBe(false);
    expect(roomChoices(s).map((r) => r.id)).toContain('expedition');
  });

  it('swapping into a room with a crew cap sends the extra kobolds idle', () => {
    const s = rich(game());
    s.research.done.push('proper-kitchen', 'lab-notebooks', 'bunk-beds', 'storytelling', 'seam-reading', 'war-drums');
    for (const w of ['market-town', 'dwarf-hold', 'wizard-tower', 'walled-city']) s.dragon.wins[w] = 1;
    s.crews.expedition = 15;
    const idle = s.idle;
    expect(swapRoom(s, 'expedition', 'war-camp', T0)).not.toBeNull();
    expect(s.crews['war-camp']).toBe(10);
    expect(s.idle).toBe(idle + 5);
  });

  it('a swapped-out room stays gone through a save, and an old save keeps its 5', () => {
    const s = rich(game());
    s.dragon.wins['market-town'] = 1;
    swapRoom(s, 'expedition', 'trading-post', T0);
    const back = deserialize(serialize(s, T0), T0);
    expect(slotRooms(back).map((r) => r.id)).toEqual(['fields', 'pens', 'grove', 'quarry', 'trading-post']);
    expect(back.rooms['trading-post']!.refit).toBe(s.rooms['trading-post']!.refit);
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
  it('the kitchen: 2% greens saved per cook, up to 30% at 15', () => {
    const s = game();
    const plain = eatPerKobold(s);
    withRoom(s, 'kitchen', 10);
    expect(eatPerKobold(s)).toBeCloseTo(plain * 0.8);
    s.idle = 30;
    assign(s, 'kitchen', 30);
    expect(eatPerKobold(s)).toBeCloseTo(plain * 0.7);
  });

  it('the nursery, the archive and the scrying pool', () => {
    const s = game();
    s.research.done.push('proper-kitchen', 'lab-notebooks', 'bunk-beds', 'storytelling', 'seam-reading', 'war-drums');
    const a = arrivalBoost(s);
    const lab = roomMult(s, 'lab');
    const next = pointsForNext(s);
    withRoom(s, 'nursery', 10);
    withRoom(s, 'archive', 10);
    withRoom(s, 'scrying-pool', 10);
    expect(arrivalBoost(s)).toBeCloseTo(a * 1.2);
    expect(roomMult(s, 'lab')).toBeCloseTo(lab * 1.3);
    expect(pointsForNext(s)).toBeCloseTo(next / 1.5);
  });

  it('the dwarf forge and the war camp', () => {
    const s = hatched(game(), 100);
    const iron = craftCost('iron', s).iron;
    const trip = tripHours(s, targetDef('village')!);
    withRoom(s, 'dwarf-forge', 10);
    withRoom(s, 'war-camp', 10, 'grove');
    expect(craftCost('iron', s).iron).toBe(Math.ceil(TUNING.craft.cost.iron.iron * 0.8));
    expect(craftCost('iron', s).iron).toBeLessThanOrEqual(iron);
    expect(tripHours(s, targetDef('village')!)).toBeCloseTo(trip * 0.75);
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
    // trained: each fights ×combat.trained, through the same multipliers
    const plain10 = raidPower(s, 10, gear(), 0) - raidPower(s, 0, gear(), 0);
    expect(raidPower(s, 10, gear(), 10) - raidPower(s, 0, gear(), 0)).toBeCloseTo(plain10 * TUNING.combat.trained);
    s.idle += 10;
    // it went hungry over the day (no pens here): fed, it can raid
    s.dragon.why = null;
    expect(sendRaid(s, 'farmstead', 10, s.lastTick + H)).toBe(true);
    expect(s.dragon.raid?.trained).toBe(10);
  });
});

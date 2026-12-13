import { describe, expect, it } from 'vitest';
import {
  arrivalFood,
  arrivalSeconds,
  assign,
  beds,
  capacity,
  digCost,
  food,
  foundWarren,
  nextArrival,
  nextSpotAt,
} from '../src/game/economy';
import { fits, inRoom, population, spare, working } from '../src/game/rooms';
import { advanceTo, arrive, tick } from '../src/game/tick';
import { TUNING } from '../src/game/tuning';
import { game, H, T0 } from './helpers';

describe('a faster start', () => {
  it('the fields and den start bigger', () => {
    const s = game();
    expect(s.rooms.fields!.size).toBe(TUNING.fieldsStart);
    expect(s.rooms.den!.size).toBe(TUNING.denStart);
    expect(s.rooms.quarry!.size).toBe(TUNING.roomStart);
  });

  it("a room's first paces dig faster, but not the den's, and cost the same per pace", async () => {
    const { digRate, easyDig } = await import('../src/game/economy');
    const s = game();
    s.idle = 0;
    // the same 5 spare diggers either way
    s.crews.quarry = TUNING.roomStart / TUNING.pacesPerWorker + 5;
    expect(easyDig(s, 'quarry')).toBe(TUNING.easyDigMult);
    const fast = digRate(s, 'quarry');
    s.rooms.quarry!.size = TUNING.easyDigPaces;
    s.crews.quarry = TUNING.easyDigPaces / TUNING.pacesPerWorker + 5;
    expect(easyDig(s, 'quarry')).toBe(1);
    expect(digRate(s, 'quarry')).toBeCloseTo(fast / TUNING.easyDigMult);
    s.rooms.den!.size = 10;
    expect(easyDig(s, 'den')).toBe(1);
  });
});

describe('rooms', () => {
  it('kobolds work a room up to its size, and the rest dig it bigger', () => {
    const s = game();
    s.idle = 5;
    assign(s, 'quarry', 5);
    expect(fits(s, 'quarry')).toBe(3);
    expect(working(s, 'quarry')).toBe(3);
    expect(spare(s, 'quarry')).toBe(2);
    s.res.wood = 1000;
    s.res.stone = 1000;
    s.res.greens = 10_000;
    const before = s.rooms.quarry!.size;
    tick(s, 3600);
    expect(s.rooms.quarry!.size).toBeGreaterThan(before + 5);
    expect(s.res.wood).toBeLessThan(1000);
  });

  it('everyone in the den digs it, which makes beds', () => {
    const s = game();
    s.idle = 2;
    assign(s, 'den', 2);
    expect(spare(s, 'den')).toBe(2);
    s.res.greens = 10_000;
    const b = beds(s);
    tick(s, 10 * 3600);
    expect(beds(s)).toBeGreaterThan(b);
  });

  it('digging costs rise with size', () => {
    const s = game();
    expect(digCost(s, 500).wood).toBeGreaterThan(digCost(s, 100).wood * 5);
  });

  it('3 is the new 2: a work room digs like one 10 paces smaller, the den and lair do not', () => {
    const s = game();
    expect(digCost(s, 40, 'fields').wood).toBeCloseTo(digCost(s, 30).wood);
    expect(digCost(s, TUNING.roomStart, 'quarry').wood).toBeCloseTo(digCost(s, TUNING.roomStart - TUNING.workRoomDigOffset).wood);
    expect(digCost(s, 100, 'den').wood).toBeCloseTo(digCost(s, 100).wood);
    expect(digCost(s, 100, 'lair').wood).toBeCloseTo(digCost(s, 100).wood);
  });

  it('diggers stop without wood or stone', () => {
    const s = game();
    s.idle = 3;
    assign(s, 'den', 3);
    s.res.wood = 0;
    s.res.greens = 10_000;
    const before = s.rooms.den!.size;
    tick(s, 3600);
    expect(s.rooms.den!.size).toBe(before);
  });

  it('a room holds a day of work at full capacity', () => {
    const s = game();
    expect(capacity(s, 'stone')).toBe(TUNING.storageHours * fits(s, 'quarry') * TUNING.perWorkerPerHour.stone);
    expect(capacity(s, 'copper')).toBe(Infinity);
  });

  it('what a full store makes is lost, and says so', () => {
    const s = game();
    s.idle = 2;
    assign(s, 'quarry', 2);
    s.res.greens = 100_000;
    s.res.stone = capacity(s, 'stone');
    const r = tick(s, 3600);
    expect(r.lost.stone).toBeGreaterThan(0);
  });
});

describe('food', () => {
  it('with no greens, everyone but the field kobolds slows to match the fields', () => {
    const s = game();
    s.idle = 6;
    assign(s, 'fields', 1);
    assign(s, 'quarry', 2);
    s.res.greens = 0;
    const fd = food(s, 30);
    // one field kobold makes 30; six kobolds eat 60
    expect(fd.factor).toBeCloseTo(0.5, 5);
    const r = tick(s, 3600);
    expect(r.gained.stone).toBeCloseTo(2 * TUNING.perWorkerPerHour.stone * 0.5, 0);
    expect(r.gained.greens).toBeCloseTo(30, 0);
    expect(population(s)).toBe(6); // nobody starves
  });

  it('greens in store keep everyone at full pace until they run out', () => {
    const s = game();
    s.idle = 4;
    assign(s, 'quarry', 2);
    s.res.greens = 1000;
    expect(food(s, 30).factor).toBe(1);
  });

  it('short food slows arrivals, and just enough food stops them', () => {
    const s = game();
    s.idle = 3;
    assign(s, 'fields', 1);
    s.res.greens = 0;
    expect(arrivalFood(s)).toBe(0);
    expect(arrive(s, 100 * 3600)).toBe(0);
    s.res.greens = 0;
    assign(s, 'fields', 1);
    s.idle += 1;
    assign(s, 'fields', 1); // three field kobolds feed nine
    expect(arrivalFood(s)).toBe(1);
  });

  it("arrivals reach full speed with a few kobolds' worth of greens to spare, scaling evenly below that", async () => {
    const { greensEaten, pensGreens, roomOutput, eatPerKobold } = await import('../src/game/economy');
    const s = game();
    s.idle = 3;
    assign(s, 'fields', 3);
    s.res.greens = 0;
    const spare = roomOutput(s, 'fields') - greensEaten(s) - pensGreens(s);
    expect(arrivalFood(s)).toBeCloseTo(Math.min(1, spare / (TUNING.arrivalFoodKobolds * eatPerKobold(s))));
    // store adds a twelfth an hour: top it up to exactly one kobold's worth short of full speed
    const need = TUNING.arrivalFoodKobolds * eatPerKobold(s);
    if (spare < need) {
      s.res.greens = (need - spare) * 12;
      expect(arrivalFood(s)).toBeCloseTo(1);
    }
  });

  it('newcomers set to "where needed" go to the fields when food is short', () => {
    const s = game();
    s.newcomer = 'auto';
    s.rooms.den!.size = 500;
    s.res.greens = 5000;
    advanceTo(s, T0 + 3 * H);
    expect(inRoom(s, 'fields')).toBeGreaterThan(0);
  });
});

describe('next arrival', () => {
  it('counts down to the next kobold, or says why nobody can come', () => {
    const s = game();
    s.res.greens = 5000;
    const every = arrivalSeconds(s);
    s.arrivalProgress = every / 4;
    const a = nextArrival(s);
    expect('seconds' in a && a.seconds).toBeCloseTo(every * 0.75, 5);
    s.idle = beds(s);
    expect(nextArrival(s)).toEqual({ why: 'beds' });
    s.idle = 3;
    s.res.greens = 0;
    expect(nextArrival(s)).toEqual({ why: 'food' });
  });
});

describe('a new warren', () => {
  it('starts with a few idle kobolds, and a small warren fills fast', () => {
    const s = game();
    s.chief = null;
    foundWarren(s, { name: 'Snik' });
    expect(s.idle).toBe(TUNING.startKobolds);
    s.res.greens = 5000;
    const small = arrivalSeconds(s);
    s.idle = TUNING.earlyKobolds;
    s.rooms.den!.size = 1000;
    expect(small).toBeLessThan(arrivalSeconds(s) / 4);
    expect(small).toBeLessThan(5 * 60);
  });
});

describe('next spot', () => {
  it('says how big a room must get for one more worker or bed', () => {
    const s = game();
    s.rooms.quarry!.size = 25;
    expect(nextSpotAt(s, 'quarry')).toBe(3 * TUNING.pacesPerWorker);
    s.rooms.den!.size = 50;
    expect(nextSpotAt(s, 'den')).toBe(11 * TUNING.pacesPerBed);
    expect(nextSpotAt(s, 'lair')).toBe(null);
  });
});

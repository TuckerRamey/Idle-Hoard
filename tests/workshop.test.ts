import { describe, expect, it } from 'vitest';
import {
  autoKeep,
  craftCost,
  craftRate,
  craftStep,
  held,
  ironFloor,
  keepOf,
  lineOpen,
  lineStatus,
  nextPiece,
  nudgeKeep,
  setIronReserve,
  setLineAuto,
  setLineOn,
  setStar,
  workingOn,
} from '../src/game/craft';
import { sendRaid } from '../src/game/raids';
import { TARGETS } from '../src/game/data';
import { autoRoom, capacity } from '../src/game/economy';
import { demote, nameKobold, newKobold, seats } from '../src/game/named';
import { newRun } from '../src/game/legacy';
import { fits, population } from '../src/game/rooms';
import { normalize } from '../src/game/save';
import type { GameState } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { bandRooms } from '../src/render/layout';
import { game, hatched, T0 } from './helpers';

const C = TUNING.craft;

/** A warren with a workshop, three makers, no elder, and plenty of iron and wood. */
function shop(gear = true): GameState {
  const s = game();
  s.research.done.push('scientific-method', 'iron-sense', 'crafting-elder', ...(gear ? ['raid-gear'] : []));
  s.crews.crafter = 3;
  s.res.iron = capacity(s, 'iron');
  s.res.wood = 5000;
  return s;
}

function elder(s: GameState) {
  const k = newKobold(s, 'Mog', '', 'crafter', 0);
  k.elderSince = T0;
  return k;
}

describe('the workshop', () => {
  it('opens with its research, takes no slot, and fits three makers to start', () => {
    const s = game();
    expect(seats(s)).not.toContain('crafter');
    expect(bandRooms(s)).not.toContain('crafter');
    const w = shop();
    expect(seats(w).filter((x) => x === 'crafter')).toEqual(['crafter']);
    expect(bandRooms(w)).toContain('crafter');
    expect(fits(w, 'crafter')).toBe(3);
  });

  it('works without an elder, and the elder works in it and speeds everyone up', () => {
    const s = shop();
    expect(craftRate(s)).toBeCloseTo(3);
    s.crews.crafter = 2;
    const k = elder(s);
    expect(craftRate(s)).toBeCloseTo(3 * (1 + TUNING.elderBase));
    k.perks = ['quick-hands'];
    expect(craftRate(s)).toBeCloseTo(3 * (1 + TUNING.elderBase) * (1 + TUNING.perk.quickHands));
  });

  it('an elder sent back joins the crew, and nobody is named into the seat by a story', () => {
    const s = shop();
    const n = population(s);
    expect(nameKobold(s, 'crafter', '', '', T0, () => 0)).toBe(null);
    demote(s, elder(s).id);
    expect(s.crews.crafter).toBe(4);
    expect(population(s)).toBe(n + 1);
  });

  it('newcomers sent where needed staff it', () => {
    const s = shop();
    s.crews = { fields: 5, grove: 1, quarry: 1, expedition: 1, pens: 1, lab: 1 };
    expect(autoRoom(s)).toBe('crafter');
  });
});

describe('the two lines', () => {
  it('three makers make iron gear at one an hour, paid for as each is finished', () => {
    const s = shop();
    setStar(s, 'gear');
    const iron = s.res.iron;
    craftStep(s, 2.5);
    expect(s.gear).toBe(2);
    expect(s.res.iron).toBe(iron - 2 * craftCost('gear', s).iron);
    expect(s.craft.lines.gear.work).toBeCloseTo(1.5);
    expect(s.kits).toBe(0);
  });

  it('the starred line is made first, then the other, and both stop when full', () => {
    const s = shop();
    s.res.iron = 1e6;
    craftStep(s, (C.autoKits * C.hours.kits) / 3 + 1e-6);
    expect([s.kits, s.gear]).toEqual([C.autoKits, 0]);
    expect(workingOn(s)).toBe('gear');
    craftStep(s, 1000);
    expect([s.kits, s.gear]).toEqual([C.autoKits, C.autoGear]);
    expect(workingOn(s)).toBe(null);
    s.kits -= 1;
    expect(workingOn(s)).toBe('kits');
  });

  it('war gear needs its research, and a line switched off makes nothing', () => {
    expect(lineOpen(shop(false), 'gear')).toBe(false);
    const s = shop();
    setLineOn(s, 'kits', false);
    expect(lineStatus(s, 'kits').kind).toBe('off');
    craftStep(s, 1);
    expect([s.kits, s.gear]).toEqual([0, 1]);
  });

  it('leaves the iron it is told to alone, and says what it is short of', () => {
    const s = shop();
    s.res.iron = ironFloor(s) + 4;
    expect(ironFloor(s)).toBeCloseTo(C.reserveStart * capacity(s, 'iron'));
    expect(lineStatus(s, 'kits')).toMatchObject({ kind: 'waiting', short: 'iron', by: craftCost('kits', s).iron - 4 });
    s.craft.lines.kits.work = 1;
    craftStep(s, 100);
    expect([s.kits, s.craft.lines.kits.work]).toEqual([0, 1]);
    setIronReserve(s, 0);
    craftStep(s, 1);
    expect(s.kits).toBeGreaterThan(0);
    s.res.wood = 0;
    s.res.iron = 500;
    expect(lineStatus(s, 'gear')).toMatchObject({ kind: 'waiting', short: 'wood' });
  });

  it('a line short of iron lets the makers move to one that is not', () => {
    const s = shop();
    setStar(s, 'gear');
    s.res.iron = ironFloor(s) + craftCost('kits', s).iron;
    expect(workingOn(s)).toBe('kits');
  });
});

describe('how many to keep', () => {
  it('Auto follows the guards and the biggest band sent raiding, and gear out raiding still counts', () => {
    const s = hatched(shop(), 200);
    s.crews.watch = 0;
    expect(autoKeep(s, 'gear')).toBe(C.autoGear);
    s.idle = 30;
    s.gear = 25;
    expect(sendRaid(s, TARGETS[0]!.id, 30, T0)).toBe(true);
    expect(s.gear).toBe(0);
    expect([held(s, 'gear'), keepOf(s, 'gear')]).toEqual([25, 30]);
    s.crews.watch = 5;
    expect(keepOf(s, 'gear')).toBe(35);
  });

  it('− and + start from the number shown and turn Auto off; Auto turns it back on', () => {
    const s = shop();
    nudgeKeep(s, 'kits', 1);
    expect([keepOf(s, 'kits'), s.craft.lines.kits.auto]).toEqual([15, false]);
    nudgeKeep(s, 'kits', -1);
    expect(keepOf(s, 'kits')).toBe(10);
    nudgeKeep(s, 'kits', -1);
    expect(keepOf(s, 'kits')).toBe(9);
    for (let i = 0; i < 20; i++) nudgeKeep(s, 'kits', -1);
    expect(keepOf(s, 'kits')).toBe(0);
    for (let i = 0; i < 300; i++) nudgeKeep(s, 'kits', 1);
    expect(keepOf(s, 'kits')).toBe(C.keepMax);
    setLineAuto(s, 'kits');
    expect(keepOf(s, 'kits')).toBe(C.autoKits);
  });
});

describe('runed kit', () => {
  it('swaps iron sets one for one, for no hoard metal, and stops when all are swapped', () => {
    const s = shop();
    s.legacy.relics = [TUNING.depths.runedDepth];
    s.gear = C.autoGear;
    s.kits = C.autoKits;
    s.res.iron = 1e6;
    s.res.platinum = 70;
    expect(nextPiece(s, 'gear')).toBe('runed');
    craftStep(s, C.hours.runed / 3 + 1e-6);
    expect([s.gear, s.runed]).toEqual([C.autoGear - 1, 1]);
    craftStep(s, 10_000);
    expect([s.gear, s.runed, s.res.platinum]).toEqual([0, C.autoGear, 70]);
  });
});

describe('old saves and new warrens', () => {
  /** A save from when crafting was one elder at a bench. */
  function bench(mode: string, idle: number) {
    const s = shop();
    delete s.crews.crafter;
    elder(s);
    s.idle = idle;
    s.gear = 7;
    s.runed = 2;
    const raw = JSON.parse(JSON.stringify(s));
    raw.craft = { mode, progress: 0.5 };
    delete raw.rooms.crafter;
    return raw;
  }

  it('the bench becomes a workshop: the elder stays, two idle kobolds join, and nothing is lost', () => {
    const b = normalize(bench('gear', 5), T0);
    expect([b.crews.crafter, b.idle, b.gear, b.runed]).toEqual([2, 3, 7, 2]);
    expect(b.craft.star).toBe('gear');
    expect(b.craft.lines.gear.work).toBeCloseTo(C.hours.gear / 2);
    expect(craftRate(b)).toBeGreaterThanOrEqual(3);
    // and only once
    const again = normalize(JSON.parse(JSON.stringify(b)), T0);
    expect([again.crews.crafter, again.idle]).toEqual([2, 3]);
    expect(again.craft).toEqual(b.craft);
  });

  it('with nobody idle, or no bench yet, nobody is moved', () => {
    expect(normalize(bench('kits', 0), T0).crews.crafter ?? 0).toBe(0);
    const s = game();
    s.idle = 4;
    const raw = JSON.parse(JSON.stringify(s));
    delete raw.rooms.crafter;
    expect(normalize(raw, T0).idle).toBe(4);
  });

  it('settings survive a save, and a new warren keeps the iron setting', () => {
    const s = shop();
    setIronReserve(s, 0.6);
    nudgeKeep(s, 'gear', 1);
    setLineOn(s, 'kits', false);
    expect(normalize(JSON.parse(JSON.stringify(s)), T0).craft).toEqual(s.craft);
    const next = newRun(s, T0);
    expect(next.craft.reserve).toBeCloseTo(0.6);
    expect(next.craft.lines.gear.auto).toBe(true);
  });
});

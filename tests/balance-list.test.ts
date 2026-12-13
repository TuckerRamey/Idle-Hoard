// The balance list (plans/balance-list.md, 6 and 7 Dec): one test or more per change.

import { describe, expect, it } from 'vitest';
import { colonyOutput, foundColony, setFocus } from '../src/game/colonies';
import { siteSeat } from '../src/game/colony-sites';
import { roomDef, TARGETS } from '../src/game/data';
import { growBoost, meatGrowing, meatNeed } from '../src/game/dragon';
import { dragonStep } from '../src/game/dragon-step';
import { arrivalSeconds, assign, beds } from '../src/game/economy';
import { crewCap, crewFull, population, roomUnlocked } from '../src/game/rooms';
import { tick } from '../src/game/tick';
import { newRun, runGateText } from '../src/game/legacy';
import { noteRaidWin } from '../src/game/challenges';
import { findPlaces, placeFound, raidBlocked, raidReturn, sendRaid } from '../src/game/raids';
import { appoint } from '../src/game/named';
import { buildRoom } from '../src/game/room-actions';
import { deserialize, serialize } from '../src/game/save';
import { setSnailReserve, snailsHeld, snailsOff, snailStep } from '../src/game/snails';
import { newGame, type GameState } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { game, H, hatched, T0 } from './helpers';

const reload = (s: GameState, at = T0) => deserialize(serialize(s, at), at);

describe('1. fitting out a room', () => {
  it('takes an hour, and a refit from an older save finishes no later than a new one would', () => {
    expect(TUNING.slots.refitHours).toBe(1);
    const s = game();
    s.research.done.push('scientific-method', 'wide-halls');
    s.res.wood = s.res.stone = 1000;
    const line = buildRoom(s, 'kitchen', T0) ?? buildRoom(s, 'training-pit', T0);
    if (line) expect(line).toMatch(/in an hour/);
    const id = Object.keys(s.rooms).find((r) => s.rooms[r]!.refit)!;
    if (id) expect(s.rooms[id]!.refit).toBe(T0 + H);
    // an old 12-hour refit
    s.rooms.grove!.refit = T0 + 12 * H;
    expect(reload(s).rooms.grove!.refit).toBe(T0 + H);
  });
});

describe('2. the gem cutters', () => {
  it('are gone, and an old save that had them frees the slot and idles the cutters', () => {
    expect(roomDef('gem-cutters')).toBeUndefined();
    const s = game();
    const raw = JSON.parse(serialize(s, T0));
    raw.state.rooms['gem-cutters'] = { size: 50, made: 0.5 };
    raw.state.crews['gem-cutters'] = 7;
    raw.state.newcomer = 'gem-cutters';
    const back = deserialize(JSON.stringify(raw), T0);
    expect(back.rooms['gem-cutters']).toBeUndefined();
    expect(back.crews['gem-cutters']).toBeUndefined();
    expect(back.idle).toBe(s.idle + 7);
    expect(back.newcomer).toBe('auto');
    expect(roomUnlocked(back, 'gem-cutters')).toBe(false);
  });
});

describe('3. the nursery', () => {
  it('takes at most 20 nurses (its cap ÷ each nurse)', () => {
    const s = game();
    // a subroom of the den: its space is the den's size at the usual paces a worker
    s.rooms.nursery = { size: 0 };
    s.rooms.den!.size = 1000;
    s.idle = 30;
    expect(crewCap(s, 'nursery')).toBe(20);
    expect(assign(s, 'nursery', 30)).toBe(20);
    expect(crewFull(s, 'nursery')).toBe(true);
    expect(assign(s, 'nursery', 1)).toBe(0);
    expect(s.idle).toBe(10);
    // so do the other rooms with a capped bonus; the rest have none
    expect([
      crewCap(s, 'kitchen'),
      crewCap(s, 'archive'),
      crewCap(s, 'dwarf-forge'),
      crewCap(s, 'scrying-pool'),
      crewCap(s, 'war-camp'),
    ]).toEqual([15, 30, 10, 10, 10]);
    expect(crewCap(s, 'pens')).toBe(Infinity);
    // an older save with too many: the extra go idle
    s.crews.nursery = 26;
    const back = reload(s);
    expect(back.crews.nursery).toBe(20);
    expect(back.idle).toBe(16);
  });
});

describe('4. the first new run', () => {
  it('comes from the village, and every gate after is one place earlier', () => {
    expect(TUNING.legacy.runGates).toEqual(['village', 'market-town', 'dwarf-hold', 'wizard-tower']);
    const s = hatched(game(), 100);
    expect(runGateText(s)).toMatch(/beat the village/);
    const lines = noteRaidWin(s, 'village', T0);
    expect(lines.join(' ')).toMatch(/copper-coloured egg/);
    // the platinum egg is the wizard's tower's now
    expect(noteRaidWin(s, 'wizard-tower', T0).join(' ')).toMatch(/turned platinum/);
    expect(noteRaidWin(s, 'walled-city', T0).join(' ')).not.toMatch(/egg/);
  });
});

describe('5. hidden raid places', () => {
  it('a new warren knows only the farmstead, hamlet and village', () => {
    const s = newGame(T0);
    expect(TARGETS.filter((t) => placeFound(s, t.id)).map((t) => t.id)).toEqual(['farmstead', 'hamlet', 'village']);
    const h = hatched(s, 100);
    expect(
      raidBlocked(
        h,
        TARGETS.find((t) => t.id === 'market-town')!,
        T0,
      ),
    ).toMatch(/Nobody knows the way/);
  });

  it('a place turns up once the dragon and the idle kobolds reach half its strength', () => {
    const s = hatched(newGame(T0), 100);
    s.chief = { name: 'Snik', since: T0, perks: [], offer: [] };
    // a 100-pace dragon has 140 might: half the market town's 500 is 250
    expect(findPlaces(s)).toEqual([]);
    s.idle = 120;
    const lines = findPlaces(s);
    expect(lines.join(' ')).toMatch(/market town/);
    expect(placeFound(s, 'market-town')).toBe(true);
    expect(placeFound(s, 'dwarf-hold')).toBe(false);
  });

  it('a win brings home a note pointing the way to the next place, and found places stay found', () => {
    const s = hatched(newGame(T0), 400);
    s.chief = { name: 'Snik', since: T0, perks: [], offer: [] };
    s.legacy.found.push('market-town', 'dwarf-hold', 'wizard-tower');
    expect(sendRaid(s, 'wizard-tower', 0, T0)).toBe(true);
    s.dragon.raid!.chance = 1;
    const r = raidReturn(s, T0 + 6 * H, () => 0.5);
    expect(r.lines.join(' ')).toMatch(/a map to the walled city/);
    expect(placeFound(s, 'walled-city')).toBe(true);
    const next = newRun(s, T0 + 10 * H);
    expect(placeFound(next, 'walled-city')).toBe(true);
    expect(placeFound(next, 'ancient-keep')).toBe(false);
  });

  it('older saves know the first three and every place already beaten', () => {
    const s = game();
    const raw = JSON.parse(serialize(s, T0));
    delete raw.state.legacy.found;
    raw.state.legacy.milestones = ['raid:dwarf-hold'];
    const back = deserialize(JSON.stringify(raw), T0);
    expect(back.legacy.found.sort()).toEqual(['dwarf-hold', 'farmstead', 'hamlet', 'village']);
  });
});

describe('6. the snail reserve', () => {
  it("has an off step at 100%: they never dig, and that isn't a shortage", () => {
    const s = hatched(game(), 100);
    noteRaidWin(s, 'wizard-tower', T0);
    const next = newRun(s, T0 + H);
    setSnailReserve(next, 1);
    expect(snailsOff(next)).toBe(true);
    expect(snailsHeld(next)).toBe(false);
    next.res.wood = next.res.stone = 0;
    const sizes = JSON.stringify(Object.fromEntries(Object.entries(next.rooms).map(([k, r]) => [k, r.size])));
    const lines: string[] = [];
    for (let h = 1; h <= 48; h++) lines.push(...snailStep(next, 1, T0 + (1 + h) * H, () => 0.5).lines);
    expect(JSON.stringify(Object.fromEntries(Object.entries(next.rooms).map(([k, r]) => [k, r.size])))).toBe(sizes);
    expect(lines.some((l) => l.includes('The snails have stopped'))).toBe(false);
    expect(reload(next).legacy.snails.reserve).toBe(1);
  });
});

describe('7. crowding', () => {
  it('is 1.6: the same at 45 kobolds, and arrivals about 1.3× as fast at 200', () => {
    expect(TUNING.crowdPower).toBe(1.6);
    const crowd = (pop: number, p: number) => 1 + (pop / TUNING.crowdScale) ** p;
    expect(crowd(45, 1.6)).toBeCloseTo(crowd(45, 1.8));
    expect(crowd(200, 1.8) / crowd(200, 1.6)).toBeCloseTo(1.3, 1);
    expect(crowd(800, 1.8) / crowd(800, 1.6)).toBeCloseTo(1.8, 1);
    expect(arrivalSeconds(game())).toBeGreaterThan(0);
  });
});

describe("8. the dragon's meat", () => {
  function fed(size = 100) {
    const s = hatched(game(), size);
    s.rooms.lair!.size = 10_000;
    s.res.platinum = 1e6;
    return s;
  }

  it('while it grows, meat × its growth boosts; meat per pace grown stays the same', () => {
    const s = fed();
    s.legacy.ranks.friend = 1;
    expect(growBoost(s)).toBeCloseTo(1 + TUNING.boosts.friend.each);
    expect(meatGrowing(s)).toBeCloseTo(meatNeed(s) * growBoost(s));
    s.res.meat = 1e6;
    dragonStep(s, 3600, T0 + H, () => 0.5);
    expect(s.dragon.why).toBe(null);
    expect(1e6 - s.res.meat).toBeCloseTo(meatGrowing(s, 100));
  });

  it('stuck on the hoard, it eats only the plain amount', () => {
    const s = fed();
    s.legacy.ranks.friend = 2;
    s.res.platinum = 0;
    s.res.copper = 1000;
    s.res.meat = 1e6;
    dragonStep(s, 3600, T0 + H, () => 0.5);
    expect(s.dragon.why).toBe('hoard');
    expect(1e6 - s.res.meat).toBeCloseTo(meatNeed(s));
  });

  it("short of what growing takes, it goes hungry, eats the plain amount, and won't raid", () => {
    const s = fed();
    s.legacy.ranks.friend = 5;
    s.res.meat = meatNeed(s) * 1.5;
    dragonStep(s, 3600, T0 + H, () => 0.5);
    expect(s.dragon.why).toBe('hungry');
    expect(s.dragon.size).toBe(100);
    expect(s.res.meat).toBeCloseTo(meatNeed(s) * 0.5);
    expect(raidBlocked(s, TARGETS[0]!, T0 + 2 * H)).toMatch(/hungry/);
    expect(sendRaid(s, 'farmstead', 0, T0 + 2 * H)).toBe(false);
  });
});

describe('9. colonies', () => {
  function colony(kind = 'warm-vents') {
    const s = game();
    s.research.done.push('scientific-method', 'tunnel-maps', 'wayfinding');
    s.colonies.sites.push({ id: 1, kind, foundAt: T0, colony: null });
    return s;
  }

  it("found on a site's best two, and send 75% of the primary and 25% of the secondary", () => {
    const s = colony();
    s.idle = 31;
    s.res.wood = s.res.stone = s.res.greens = 1e5;
    s.candidates[siteSeat(1)] = [{ name: 'Bold', perk: 'taskmaster', look: 0 }];
    appoint(s, siteSeat(1), 0, T0);
    expect(foundColony(s, 1, T0)).toMatch(/led/);
    const c = s.colonies.sites[0]!.colony!;
    expect(c.focus).toBe('kobolds');
    c.second = 'greens';
    c.pop = 120;
    s.named = [];
    const out = colonyOutput(s, 1);
    const P = TUNING.colony.perKobold;
    expect(out.kobolds).toBeCloseTo(120 * 0.75 * 2 * P.kobolds);
    expect(out.greens).toBeCloseTo(120 * 0.25 * 1 * P.greens);
  });

  it('primary and secondary must differ: picking the other one swaps them', () => {
    const s = colony('dwarf-hall');
    s.colonies.sites[0]!.colony = { focus: 'stone', second: 'copper', pop: 80, foundedAt: T0 };
    expect(setFocus(s, 1, 'copper')).toBe(true);
    expect(s.colonies.sites[0]!.colony).toMatchObject({ focus: 'copper', second: 'stone' });
    expect(setFocus(s, 1, 'copper', 'copper')).toBe(false);
    expect(colonyOutput(s, 1).iron).toBeGreaterThan(0);
  });

  it('older saves map food, stone and wood, and metals to a primary and secondary', () => {
    const s = colony('fungal-forest');
    s.colonies.sites.push(
      { id: 2, kind: 'dwarf-hall', foundAt: T0, colony: null },
      { id: 3, kind: 'crystal-grotto', foundAt: T0, colony: null },
    );
    const raw = JSON.parse(serialize(s, T0));
    raw.state.colonies.sites[0].colony = { focus: 'build', pop: 40, foundedAt: T0 };
    raw.state.colonies.sites[1].colony = { focus: 'food', pop: 40, foundedAt: T0 };
    raw.state.colonies.sites[2].colony = { focus: 'metals', pop: 40, foundedAt: T0 };
    const back = deserialize(JSON.stringify(raw), T0);
    expect(back.colonies.sites.map((x) => [x.colony!.focus, x.colony!.second])).toEqual([
      ['wood', 'stone'],
      ['greens', 'meat'],
      ['copper', 'stone'],
    ]);
  });

  it("kobolds sent home move in while there are beds, and research goes to the lab's project", () => {
    const s = colony();
    s.colonies.sites[0]!.colony = { focus: 'kobolds', second: 'research', pop: 120, foundedAt: T0 };
    s.res.greens = 1e6;
    const before = population(s);
    const banked = s.research.banked;
    tick(s, 10 * 3600, T0);
    expect(population(s)).toBeLessThanOrEqual(beds(s));
    expect(population(s)).toBeGreaterThan(before);
    expect(s.research.banked).toBeGreaterThan(banked);
  });
});

describe('12. evolutions', () => {
  it('the Elder form queues a window naming what it became and what was gained', () => {
    const s = hatched(game(), TUNING.elderSize - 0.1);
    s.rooms.lair!.size = 100_000;
    s.res.platinum = 1e6;
    s.res.meat = 1e9;
    dragonStep(s, 3600, T0 + H, () => 0.5);
    expect(s.dragon.form).toBe('copper');
    expect(s.evolved).toHaveLength(1);
    expect(s.evolved[0]!.title).toMatch(/copper dragon/);
    expect(s.evolved[0]!.gains.join(' ')).toMatch(/50% stronger/);
    expect(reload(s).evolved).toEqual(s.evolved);
  });
});

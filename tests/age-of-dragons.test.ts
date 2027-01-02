import { describe, expect, it } from 'vitest';
import { crowns, inDragons, kindMet, nextKinds, prideFor, seasonOpen } from '../src/game/ages';
import { eraName, nextLineage } from '../src/game/bloodline';
import { craftStep, sewingNow } from '../src/game/craft';
import { targetDef } from '../src/game/data';
import { hoardWanted, meatGrowing, meatNeed } from '../src/game/dragon';
import { growRate } from '../src/game/dragon-step';
import { headHome, hoardCesrium, legacyCard, newRun, newRunInDepths, newRunInDragons, newRunsOpen } from '../src/game/legacy';
import { KINDS } from '../src/game/kinds';
import { ahead, callMoot, chalicesWanted, feastMeat, mootBlocked, mootStep, ourScore } from '../src/game/moots';
import { bedazzling, dazzle, enter, layerHours, pageantStep, WEIRD } from '../src/game/pageant';
import { bandLeaves, dragonPower, carryWeight, raidBlocked, raidPlaces, raidReturn, tripHours } from '../src/game/raids';
import { CONTESTS, contestKey, lairsOf, rivalIn, rivalLair, rivalScore, SEASONS_NAMED } from '../src/game/rivals';
import { normalize } from '../src/game/save';
import { buyKind } from '../src/game/shop';
import { tick } from '../src/game/tick';
import { TUNING } from '../src/game/tuning';
import { rng, type GameState, type NamedKobold } from '../src/game/state';
import { game, H, hatched, T0 } from './helpers';

const D = TUNING.dragons;
const DAY = 24 * H;

/** The Kogoat of Ages, so the way is open. */
function ages(s = game()): GameState {
  s.legacy.kogoat.evolution = 6;
  s.legacy.kogoat.foundRun = 1;
  return s;
}

/** A warren in the Age of Dragons. */
function age(season = 1, size = 450): GameState {
  const s = newRunInDragons(ages(), T0, season);
  s.chief = { name: 'Snik' };
  s.seed = 42;
  s.newcomer = 'idle';
  return hatched(s, size);
}

const winSeason = (s: GameState, season: number) => s.legacy.dragons.won.push(...CONTESTS.map((c) => contestKey(season, c)));

function named(s: GameState, id = 1, name = 'Blip'): NamedKobold {
  const k: NamedKobold = {
    id,
    name,
    title: 'the Bold',
    room: 'fields',
    hours: 0,
    elderSince: null,
    look: 0,
    traits: [],
    history: [],
    perks: [],
    offer: [],
  };
  s.named.push(k);
  return k;
}

/** Enough pride, meat and hoard to host and win the hoard contest. */
function ready(s: GameState) {
  s.moot.pride = D.mootPride;
  s.res.meat = feastMeat(s.legacy.season) + 1000;
  s.res.platinum = rivalScore(s.legacy.season, 'hoard') / 1000;
}

describe('the way in and out', () => {
  it('only the Kogoat of Ages can lead an egg there', () => {
    const s = game();
    s.legacy.nextAge = 'dragons';
    expect(inDragons(newRun(s, T0 + DAY))).toBe(false);
    const t = ages();
    t.legacy.nextAge = 'dragons';
    const next = newRun(t, T0 + DAY);
    expect([next.legacy.age, next.legacy.season, next.legacy.nextAge]).toEqual(['dragons', 1, 'dragons']);
  });

  it("keeps the parent's place in the eras, and a child of it counts on from there", () => {
    const s = ages();
    s.legacy.era = 2;
    s.legacy.gen = 1;
    s.legacy.nextAge = 'dragons';
    const a = newRun(s, T0 + DAY);
    expect([a.legacy.era, a.legacy.gen]).toEqual([2, 1]);
    expect(eraName(2, 1, undefined, 'dragons')).toBe('Era 2, the Age of Dragons');
    headHome(a);
    const lin = nextLineage(a);
    expect([lin.era, lin.gen]).toEqual([2, 2]);
  });

  it('a run there can always be ended, and heading home leaves the age', () => {
    const s = age();
    s.legacy.beaten = [];
    expect(newRunsOpen(s)).toBe(true);
    s.legacy.nextAge = 'dragons';
    headHome(s);
    const home = newRun(s, T0 + DAY);
    expect([home.legacy.age, home.legacy.site, home.legacy.season]).toEqual(['', 'old-cave', 0]);
    expect(home.legacy.line.at(-1)).toMatchObject({ age: 'dragons', season: 1 });
  });

  it('is never the Depths at the same time', () => {
    const s = ages();
    s.legacy.nextAge = 'dragons';
    s.legacy.nextSite = 'depths';
    const next = newRun(s, T0 + DAY);
    expect([next.legacy.age, next.legacy.site, next.legacy.depth]).toEqual(['dragons', 'old-cave', 0]);
    const deep = newRunInDepths(ages(), T0 + DAY, 2);
    expect(deep.legacy.age).toBe('');
  });

  it('a challenge with no raids stays in the world as it was, and the eras move on as usual', () => {
    const s = ages();
    s.legacy.era = 1;
    s.legacy.gen = 1;
    s.legacy.nextAge = 'dragons';
    const next = newRun(s, T0 + DAY, 'peaceful');
    expect([next.legacy.age, next.legacy.gen]).toEqual(['', 2]);
    expect(newRun(s, T0 + DAY, 'small-band').legacy.age).toBe('dragons');
  });
});

describe('rivals', () => {
  it("each contest's number grows with the season and stays still within it", () => {
    for (const c of CONTESTS) for (let n = 2; n < 12; n++) expect(rivalScore(n, c)).toBeGreaterThan(rivalScore(n - 1, c));
    expect(rivalScore(1, 'hoard')).toBe(50_000_000);
    expect(rivalScore(8, 'wingspan')).toBe(750);
    expect(rivalIn(SEASONS_NAMED + 1, 'hoard')).toBe(rivalIn(1, 'hoard'));
  });

  it('their lairs are on the raid list in their own season only', () => {
    const s = age(2);
    expect(raidPlaces(s).slice(0, 4)).toEqual(lairsOf(2));
    const lair = lairsOf(2)[0]!;
    expect(targetDef(lair.id)).toEqual(lair);
    expect(raidBlocked(s, lair, s.lastTick)).toBeNull();
    expect(raidBlocked(s, lairsOf(1)[0]!, s.lastTick)).toContain('its own season');
    expect(raidBlocked(hatched(game(), 400), lair, T0)).toContain('its own season');
    expect(raidPlaces(game()).some((t) => t.rival)).toBe(false);
    for (const bad of ['rival:0:hoard', 'rival:1:nose', 'rival:x:hoard']) expect(rivalLair(bad)).toBeUndefined();
  });
});

describe('pride', () => {
  /** Raid a place with the fight's luck fixed. */
  function raid(s: GameState, id: string, luck: number): string[] {
    const t = targetDef(id)!;
    s.dragon.raid = bandLeaves(s, t, 0, s.lastTick);
    return raidReturn(s, s.lastTick, () => luck).lines;
  }

  it('comes from beating places, lairs most of all', () => {
    const s = age();
    expect(raid(s, 'village', 0).join()).toContain('Pride +1, 1 now');
    raid(s, 'walled-city', 1);
    expect(s.moot.pride).toBe(1); // too strong: only a grab, so none earned, and none lost
    const weak = lairsOf(1)[0]!;
    expect(prideFor(s, weak)).toBe(D.lairPride);
  });

  it('means nothing outside the age', () => {
    const s = hatched(game(), 450);
    expect(raid(s, 'village', 0).join()).not.toContain('Pride');
    expect(s.moot.pride).toBe(0);
  });
});

describe('moots', () => {
  it('can only be called when the contest would be won, and everything is paid for', () => {
    const s = age();
    expect(mootBlocked(s, 'hoard')).toContain('would win');
    s.res.platinum = 50_000;
    expect(mootBlocked(s, 'hoard')).toContain('pride');
    s.moot.pride = D.mootPride;
    s.res.meat = 0;
    expect(mootBlocked(s, 'hoard')).toContain('meat');
    expect(callMoot(s, 'hoard', s.lastTick)).toBeNull();
    s.res.meat = feastMeat(1);
    expect(mootBlocked(s, 'hoard')).toBeNull();
    expect(mootBlocked(hatched(ages(), 450), 'hoard')).toContain('only called');
  });

  it('uses up pride and meat, keeps the dragon home, and wins the contest when the guests leave', () => {
    const s = age();
    ready(s);
    expect(callMoot(s, 'hoard', T0)).toHaveLength(1);
    expect([s.moot.pride, s.res.meat]).toEqual([0, 1000]);
    expect(raidBlocked(s, targetDef('village')!, T0)).toContain('hosting');
    expect(callMoot(s, 'wingspan', T0)).toBeNull();
    expect(mootStep(s, T0 + H, () => 0.5)).toEqual([]);
    expect(mootStep(s, T0 + D.feastHours * H, () => 0.5).join()).toContain('1 of the 4');
    expect(s.legacy.dragons.won).toEqual(['1:hoard']);
    expect(mootBlocked(s, 'hoard')).toBe('Won.');
  });

  it('is settled over time away too', () => {
    const s = age();
    ready(s);
    callMoot(s, 'hoard', s.lastTick);
    tick(s, 2.1 * 3600);
    expect(s.legacy.dragons.won).toEqual(['1:hoard']);
  });

  it('from season 2 the guests want iron chalices, which stay on the hoard', () => {
    const s = age(3);
    ready(s);
    expect(chalicesWanted(1)).toBe(0);
    expect(mootBlocked(s, 'hoard')).toContain('8 iron chalices');
    s.craft.art.made.chalice = 8;
    expect(callMoot(s, 'hoard', T0)).not.toBeNull();
    expect(s.craft.art.made.chalice).toBe(8);
  });

  it('the warren contest counts kobolds and rooms, but not the lair', () => {
    const s = age();
    const was = ourScore(s, 'warren');
    s.rooms.lair!.size += 5_000;
    expect(ourScore(s, 'warren')).toBe(was);
    s.rooms.fields!.size += D.pacesPerPoint * 3;
    s.idle += 2;
    expect(ourScore(s, 'warren')).toBeCloseTo(was + 5);
  });
});

describe('seasons and crowns', () => {
  it('wins are kept between runs, and a won season opens the next', () => {
    const s = age();
    s.legacy.dragons.won = ['1:hoard', '1:warren'];
    s.legacy.nextAge = 'dragons';
    const again = newRun(s, T0 + DAY);
    expect([again.legacy.season, again.legacy.dragons.won.length]).toEqual([1, 2]);
    winSeason(s, 1);
    s.legacy.dragons.won = [...new Set(s.legacy.dragons.won)];
    expect([seasonOpen(s), crowns(s)]).toEqual([2, 1]);
    expect(s.legacy.season).toBe(1); // one season a run
    expect(newRun(s, T0 + DAY).legacy.season).toBe(2);
  });

  it('a crown works everywhere: less hoard wanted, and faster growth for no more meat', () => {
    const s = hatched(game(), 300);
    const before = [hoardWanted(s), growRate(s), meatGrowing(s)];
    winSeason(s, 1);
    expect(hoardWanted(s)).toBeCloseTo(before[0]! * D.crownHoard);
    expect(growRate(s)).toBeCloseTo(before[1]! * D.crownGrow);
    expect(meatGrowing(s)).toBe(before[2]);
  });

  it('cesrium counts for more the later the season', () => {
    const s = age(4);
    s.legacy.peakHoard = 1e9;
    expect(legacyCard(s).total).toBeCloseTo(hoardCesrium(1e9) * 2, 0);
  });
});

describe('the pageant', () => {
  it('dazzle is layers, borrowed finery and weird things, with someone to wear it', () => {
    const s = age();
    s.moot.layers = 2;
    s.craft.art.made.idol = 3;
    s.craft.art.made.gold = 1;
    expect(dazzle(s).total).toBe(0);
    named(s);
    enter(s, 1);
    s.moot.weird = ['cape'];
    expect(dazzle(s)).toEqual({ layers: 10, finery: 6, weird: 6, total: 22 });
  });

  it('the outfit is passed on to a new entrant, and the weird things are not', () => {
    const s = age();
    named(s);
    named(s, 2, 'Nib');
    enter(s, 1);
    s.moot.layers = 3;
    s.moot.weird = ['cape'];
    enter(s, 2);
    expect([s.moot.layers, s.moot.weird]).toEqual([3, []]);
    s.named = s.named.filter((k) => k.id !== 2);
    expect(pageantStep(s, T0, () => 0.5).join()).toContain('back to the crowd');
    expect(s.moot.entrant).toBeNull();
  });

  it('something weird happens about every 8 hours, each once, and it goes in their history', () => {
    const s = age();
    const k = named(s);
    enter(s, 1);
    const rand = rng(s);
    let t = T0;
    let hours = 0;
    for (; s.moot.weird.length < WEIRD.length && hours < 1000; hours++) pageantStep(s, (t += H), rand);
    expect(new Set(s.moot.weird).size).toBe(WEIRD.length);
    expect(hours / WEIRD.length).toBeGreaterThan(5);
    expect(hours / WEIRD.length).toBeLessThan(12);
    expect(k.history.length).toBeGreaterThan(0);
    expect(WEIRD.reduce((n, w) => n + w.dazzle, 0) / WEIRD.length).toBeCloseTo(8, 5);
  });

  it('the makers sew when no line needs them, each layer slower, and stop once it would win', () => {
    const s = age();
    s.research.done.push('scientific-method', 'iron-sense', 'crafting-elder');
    s.rooms.crafter = { size: 100 };
    s.crews.crafter = 5;
    s.craft.lines.kits.on = s.craft.lines.gear.on = false;
    s.craft.reserve = 0;
    s.res.iron = s.res.wood = 1000;
    named(s);
    expect(sewingNow(s)).toBe(false);
    enter(s, 1);
    expect(layerHours(s)).toBe(10);
    expect(sewingNow(s)).toBe(true);
    craftStep(s, 100);
    expect(dazzle(s).total).toBe(rivalScore(1, 'pageant'));
    expect(s.moot.layers).toBe(12);
    expect(s.res.iron).toBeLessThan(1000);
    expect(bedazzling(s)).toBe(false);
    expect(ahead(s, 'pageant')).toBe(true);
  });
});

describe('kinds', () => {
  it('two new ones a season at most, and every kind has a rival', () => {
    const seen = new Set<string>();
    for (let n = 1; n <= SEASONS_NAMED; n++) {
      const fresh = CONTESTS.map((c) => rivalIn(n, c).kind).filter((k) => k && !seen.has(k));
      expect(fresh.length).toBeLessThanOrEqual(2);
      for (const k of fresh) seen.add(k!);
    }
    expect([...seen].sort()).toEqual(KINDS.map((k) => k.id).sort());
  });

  it('a beaten kind hatches free in the age, and has to be bought for anywhere else', () => {
    const s = ages();
    s.legacy.dragons.won = ['1:hoard'];
    s.legacy.dragons.hatchAs = 'copper';
    expect([kindMet(s, 'copper'), kindMet(s, 'silver')]).toEqual([true, false]);
    expect(newRun(s, T0 + DAY).dragon.kind).toBeNull();
    s.legacy.nextAge = 'dragons';
    expect(nextKinds(s).map((k) => k.id)).toEqual(['copper']);
    expect(newRun(s, T0 + DAY).dragon.kind).toBe('copper');
    s.legacy.nextAge = '';
    s.legacy.points = D.kinds.price;
    expect(buyKind(s, 'silver')).toBe(false);
    expect(buyKind(s, 'copper')).toBe(true);
    expect(buyKind(s, 'copper')).toBe(false);
    const next = newRun(s, T0 + DAY);
    expect([next.dragon.kind, next.legacy.bestiary, next.dragon.trueForm]).toEqual(['copper', [], null]);
  });

  it('each stat does its one thing', () => {
    const s = hatched(game(), 400);
    const village = targetDef('village')!;
    const read = (kind: string | null) => {
      s.dragon.kind = kind;
      return [tripHours(s, village), carryWeight(s, 0, 0), dragonPower(s), meatNeed(s)] as const;
    };
    const [trip, carry, might, meat] = read(null);
    expect(read('silver')[0]).toBeCloseTo(trip * D.kinds.swift);
    expect(read('hoard')[1]).toBe(400 * D.kinds.strong);
    expect(read('magma')[2]).toBeCloseTo(might * D.kinds.fierce);
    expect(read('moss')[3]).toBeCloseTo(meat * D.kinds.lean);
    expect(read('gold')).toEqual([trip, carry, might, meat]);
  });
});

describe('saving', () => {
  it('everything comes back, and nonsense does not', () => {
    const s = age(2);
    ready(s);
    named(s);
    enter(s, 1);
    Object.assign(s.moot, { layers: 2, sewing: 3.5, weird: ['cape'], weirdAt: T0 + 5, feast: { contest: 'warren', until: T0 + H } });
    s.legacy.dragons = { won: ['1:hoard'], kinds: ['copper'], hatchAs: 'copper' };
    s.dragon.kind = 'copper';
    const back = normalize(JSON.parse(JSON.stringify(s)), T0);
    expect(back.moot).toEqual(s.moot);
    expect(back.legacy.dragons).toEqual(s.legacy.dragons);
    expect([back.legacy.age, back.legacy.season, back.legacy.nextAge, back.dragon.kind]).toEqual(['dragons', 2, 'dragons', 'copper']);
    const bad = JSON.parse(JSON.stringify(s));
    bad.legacy.dragons = { won: ['0:hoard', '1:nose', '2:hoard:x', '2:warren', '2:warren'], kinds: ['cheese'], hatchAs: 'cheese' };
    bad.moot = { pride: -4, feast: { contest: 'nose' }, weird: ['nope'], layers: 'x' };
    const fixed = normalize(bad, T0);
    expect(fixed.legacy.dragons).toEqual({ won: ['2:warren'], kinds: [], hatchAs: '' });
    expect(fixed.moot).toEqual({ pride: 0, feast: null, entrant: null, layers: 0, sewing: 0, weird: [], weirdAt: 0 });
  });

  it('a save from before the age is in the world as it was', () => {
    const old = JSON.parse(JSON.stringify(game()));
    delete old.moot;
    for (const k of ['age', 'nextAge', 'season', 'dragons']) delete old.legacy[k];
    delete old.dragon.kind;
    const s = normalize(old, T0);
    expect([s.legacy.age, s.legacy.season, s.moot.pride, s.dragon.kind]).toEqual(['', 0, 0, null]);
  });
});

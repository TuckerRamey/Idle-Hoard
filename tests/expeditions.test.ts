import { describe, expect, it } from 'vitest';
import { assign, capacity, digCost } from '../src/game/economy';
import { fits, inRoom, population } from '../src/game/rooms';
import { tick } from '../src/game/tick';
import { choosePerk, offerPerk } from '../src/game/perks';
import { assignDiscovery, cacheAmount, discover, discoveryStep, exploreStep, mineRate, pointsForNext } from '../src/game/expeditions';
import { recordDeath } from '../src/game/fears';
import { appoint, canName, demote, elderBonus, nameKobold, namedIn, namedStep, seats } from '../src/game/named';
import { craftCost, craftStep } from '../src/game/craft';
import { rng, type Discovery } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { game, H, T0 } from './helpers';
import { discoveryKind } from '../src/game/data';

function place(over: Partial<Discovery> = {}): Discovery {
  return {
    id: 1,
    kind: 'copper-seam',
    name: 'Copper seam under the Drip',
    left: 1000,
    total: 1000,
    danger: 0,
    n: 0,
    foundAt: T0,
    deathAcc: 0,
    ...over,
  };
}

describe('discoveries', () => {
  it('explorers turn one up once they have enough points', () => {
    const s = game();
    const r = exploreStep(s, pointsForNext(s) + 0.01, T0, rng(s));
    expect(s.discoveries.length + (r.lines.some((l) => l.includes('more of')) ? 1 : 0)).toBe(1);
    expect(s.explore.found).toBe(1);
  });

  it('a find of a kind already open merges, averaging danger by amount', () => {
    const s = game();
    s.discoveries.push(place({ left: 1000, danger: 0.01 }));
    // force the next roll to a copper seam
    let i = 0;
    const seq = [0.5, 0, 0, 0.99, 0.5, 0.5];
    const rand = () => seq[i++ % seq.length]!;
    for (let k = 0; k < 20 && s.discoveries[0]!.total === 1000; k++) discover(s, T0, rand);
    const d = s.discoveries.find((x) => x.kind === 'copper-seam')!;
    expect(s.discoveries.filter((x) => x.kind === 'copper-seam').length).toBe(1);
    if (d.total > 1000) {
      const added = d.total - 1000;
      expect(d.danger).toBeGreaterThan(0.001);
      expect(d.left).toBe(1000 + added);
    }
  });

  it('kobolds take from it until it runs out, then come home', () => {
    const s = game();
    s.idle = 3;
    s.discoveries.push(place({ left: 50 }));
    assignDiscovery(s, 1, 3);
    expect(s.idle).toBe(0);
    const r = discoveryStep(s, 1, T0, rng(s));
    expect(r.gained.copper).toBe(50);
    expect(s.discoveries.length).toBe(0);
    expect(s.idle).toBe(3);
  });

  it('kobolds die at its danger, and each new way of dying goes on the fear wall', () => {
    const s = game();
    s.idle = 10;
    s.discoveries.push(place({ left: 1e9, danger: 0.1 }));
    assignDiscovery(s, 1, 10);
    const r = discoveryStep(s, 2, T0, rng(s));
    expect(r.died).toBe(2);
    expect(population(s)).toBe(8);
    expect(s.losses.died).toBe(2);
    expect(Object.values(s.fears).reduce((a, f) => a + f.count, 0)).toBe(2);
  });

  it('the fear wall carves a fear once and then counts', () => {
    const s = game();
    expect(recordDeath(s, 'a goose', 'Lonely farmstead', T0)).toMatch(/fear of a goose/);
    expect(recordDeath(s, 'a goose', 'Lonely farmstead', T0)).toBe(null);
    expect(s.fears['a goose']!.count).toBe(2);
  });

  it('a kit makes a new discovery safer', () => {
    const a = game();
    const b = game();
    b.kits = 1;
    discover(a, T0, () => 0.8);
    discover(b, T0, () => 0.8);
    expect(b.kits).toBe(0);
    expect(b.discoveries[0]!.danger).toBeCloseTo(a.discoveries[0]!.danger * TUNING.kitDanger);
  });
});

describe('named kobolds and elders', () => {
  it('there are only as many names as seats, one per room', () => {
    const s = game();
    for (const r of ['den', 'fields', 'pens', 'grove', 'quarry', 'expedition', 'shrine']) s.crews[r] = 3;
    for (const r of Object.keys(s.crews)) {
      nameKobold(s, r, 'the Test', '', T0, rng(s));
      nameKobold(s, r, 'the Test', '', T0, rng(s));
    }
    for (const r of Object.keys(s.crews)) expect(namedIn(s, r).length).toBeLessThanOrEqual(1);
    expect(s.named.length).toBeLessThanOrEqual(seats(s).length);
  });

  it('a room whose seat is held names nobody new, and a room with no seat names nobody', () => {
    const s = game();
    s.crews.quarry = 2;
    expect(nameKobold(s, 'quarry', 'the Test', '', T0, rng(s))).not.toBe(null);
    expect(nameKobold(s, 'quarry', 'the Test', '', T0, rng(s))).toBe(null);
    expect(s.crews.quarry).toBe(1);
    s.idle = 1;
    expect(nameKobold(s, 'idle', 'the Test', '', T0, rng(s))).toBe(null);
    expect(canName(s)).toBe(true);
  });

  it('a named kobold who works a room long enough becomes its elder, and the room works better', () => {
    const s = game();
    s.idle = 1;
    assign(s, 'quarry', 1);
    const k = nameKobold(s, 'quarry', 'the Test', '', T0, rng(s))!;
    expect(elderBonus(s, 'quarry', T0)).toBe(1);
    namedStep(s, TUNING.elderHours * 3600, T0, rng(s));
    expect(k.elderSince).toBe(T0);
    expect(elderBonus(s, 'quarry', T0)).toBeCloseTo(1 + TUNING.elderBase);
  });

  it('an elder earns perks to pick from, one on taking the seat and more over the days', () => {
    const s = game();
    s.idle = 1;
    assign(s, 'quarry', 1);
    const k = nameKobold(s, 'quarry', 'the Test', '', T0, rng(s))!;
    namedStep(s, TUNING.elderHours * 3600, T0, rng(s));
    expect(k.offer.length).toBe(2);
    expect(new Set(k.offer).size).toBe(2);
    expect(choosePerk(s, k.id, 'lair-magic')).toBe(false);
    k.offer = ['taskmaster', 'roomy'];
    expect(choosePerk(s, k.id, 'taskmaster')).toBe(true);
    expect(k.offer).toEqual([]);
    expect(elderBonus(s, 'quarry', T0)).toBeCloseTo(1 + TUNING.elderBase + TUNING.perk.taskmaster);
    // nothing new until the next perk is due
    namedStep(s, 60, T0 + H, rng(s));
    expect(k.offer).toEqual([]);
    namedStep(s, 60, T0 + TUNING.elderPerkDays * 24 * H, rng(s));
    expect(k.offer.length).toBe(2);
    // a perk that doesn't stack is never offered twice
    k.offer = ['roomy', 'thrifty'];
    choosePerk(s, k.id, 'roomy');
    for (let i = 0; i < 20; i++) {
      k.offer = [];
      k.perks = k.perks.slice(0, 2);
      offerPerk(k, T0 + 100 * 24 * H, rng(s));
      expect(k.offer).not.toContain('roomy');
    }
  });

  it('demoting an elder sends them back to the crowd and opens the seat', () => {
    const s = game();
    s.crews.quarry = 3;
    const k = nameKobold(s, 'quarry', 'the Test', '', T0, rng(s))!;
    expect(demote(s, k.id)).toBe(null); // not an elder yet
    namedStep(s, TUNING.elderHours * 3600, T0, rng(s));
    expect(demote(s, k.id)).toContain(k.name);
    expect(s.named).not.toContain(k);
    expect(s.crews.quarry).toBe(3);
    expect(elderBonus(s, 'quarry', T0)).toBe(1);
    expect(nameKobold(s, 'quarry', 'the Next', '', T0, rng(s))).not.toBe(null);
  });

  it('perks change their room', () => {
    const s = game();
    s.idle = 1;
    assign(s, 'quarry', 1);
    const k = nameKobold(s, 'quarry', 'the Test', '', T0, rng(s))!;
    k.elderSince = T0;
    s.rooms.quarry!.size = 100;
    const before = { fits: fits(s, 'quarry'), cost: digCost(s, 100, 'quarry').wood };
    k.perks = ['roomy', 'thrifty'];
    expect(fits(s, 'quarry')).toBe(Math.floor(before.fits * (1 + TUNING.perk.roomy)));
    expect(digCost(s, 100, 'quarry').wood).toBeCloseTo(before.cost * (1 - TUNING.perk.thrifty));
  });

  it('crowd kobolds ask for the seat of crafting elder, up to a few, and the player picks one', () => {
    const s = game();
    s.research.done.push('scientific-method', 'tunnel-maps', 'iron-sense', 'crafting-elder');
    s.idle = 5;
    namedStep(s, 1000 * 3600, T0, () => 0);
    expect(s.candidates.crafter!.length).toBe(1);
    for (let i = 0; i < 10; i++) namedStep(s, 1000 * 3600, T0, () => 0);
    expect(s.candidates.crafter!.length).toBe(TUNING.candidatesMax);
    const names = s.candidates.crafter!.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    const perk = s.candidates.crafter![1]!.perk;
    const k = appoint(s, 'crafter', 1, T0)!;
    expect(k.room).toBe('crafter');
    expect(k.elderSince).toBe(T0);
    expect(k.perks).toEqual([perk]);
    expect(s.idle).toBe(4);
    expect(s.candidates.crafter).toBeUndefined();
    // a held seat gets no more asking
    namedStep(s, 1000 * 3600, T0, () => 0);
    expect(s.candidates.crafter).toBeUndefined();
    // they lead the workshop, and work in it too
    expect(inRoom(s, 'crafter')).toBe(1);
    s.res.iron = 800;
    s.res.wood = 100;
    craftStep(s, 4);
    expect(s.kits).toBeGreaterThanOrEqual(2);
    expect(s.res.iron).toBe(800 - s.kits * craftCost('kits', s).iron);
  });
});

describe('lab mishaps', () => {
  it('happen about once per so many researcher-hours, and sometimes kill', () => {
    const s = game();
    s.research.done.push('scientific-method');
    s.idle = 20;
    s.rooms.lab!.size = 200;
    assign(s, 'lab', 20);
    s.res.greens = 1e6;
    const r = tick(s, TUNING.mishapHours * 3600);
    // 20 researchers for mishapHours hours: about 20 mishaps
    expect(r.events.length).toBeGreaterThan(10);
    expect(r.died).toBeGreaterThan(0);
  });
});

describe('brought back', () => {
  it('counts what the explorers bring home', () => {
    const s = game();
    s.idle = 2;
    assign(s, 'expedition', 2);
    s.res.greens = 1e5;
    tick(s, 3600);
    expect(s.explore.brought.copper ?? 0).toBeGreaterThan(0);
  });
});

describe('mining that keeps up', () => {
  it('finds grow as fast as they get dearer, a terror at a time', async () => {
    const { findSize } = await import('../src/game/expeditions');
    const s = game();
    const p0 = pointsForNext(s),
      f0 = findSize(s);
    s.explore.found = 40;
    expect(pointsForNext(s) / p0).toBeCloseTo(findSize(s) / f0, 6);
  });

  it('the expedition elder and Foreman speed up the miners', async () => {
    const { mineRate } = await import('../src/game/expeditions');
    const s = game();
    const d = place();
    const before = mineRate(s, d);
    s.idle = 1;
    assign(s, 'expedition', 1);
    const k = nameKobold(s, 'expedition', 'the Test', '', T0, rng(s))!;
    k.elderSince = T0;
    k.perks = ['foreman', 'foreman'];
    expect(mineRate(s, d) / before).toBeCloseTo((1 + TUNING.elderBase) * (1 + 2 * TUNING.perk.foreman), 6);
  });

  it('Charting repeats, costs ×1.5 a round and leaves the rest of the tree alone', async () => {
    const { projectCost, researchDef, mult } = await import('../src/game/research');
    const s = game();
    const def = researchDef('charting')!;
    const other = researchDef('seam-reading')!;
    const c0 = projectCost(s, def).points,
      o0 = projectCost(s, other).points;
    s.research.done.push('charting', 'charting');
    expect(projectCost(s, def).points / c0).toBeCloseTo(TUNING.legacy.loreRise ** 2, 6);
    expect(projectCost(s, other).points).toBeCloseTo(o0, 6);
    expect(mult(s, 'mult', 'explore')).toBeCloseTo(1.15 ** 2, 6);
  });
});

describe('finds grow richer, not bigger (balance list, 9 Dec)', () => {
  const copper = () => 0.7; // the copper seam, with the wood and stone caches and copper open

  it('a late find holds more and is mined faster by the same growth, so it takes as long', () => {
    const early = game();
    const late = game();
    late.explore.found = 60; // the fourth terror
    discover(early, T0, copper);
    discover(late, T0, copper);
    const [e, l] = [early.discoveries[0], late.discoveries[0]];
    expect(l!.kind).toBe('copper-seam');
    expect(l!.total / e!.total).toBeCloseTo(TUNING.terrorGrowth ** 3, 3);
    expect(mineRate(late, l!) / mineRate(early, e!)).toBeCloseTo(TUNING.terrorGrowth ** 3, 5);
  });

  it('no find takes more than findCapHours of work at its own rate', () => {
    const s = game();
    s.research.done.push('deep');
    s.legacy.site = 'depths';
    s.legacy.depth = 30;
    discover(s, T0, copper);
    const d = s.discoveries[0];
    expect(d!.total / (discoveryKind(d!.kind)!.rate * (d!.rich ?? 1))).toBeLessThanOrEqual(TUNING.findCapHours + 1e-6);
  });

  it('a second find of a kind is its own place', () => {
    const s = game();
    discover(s, T0, copper);
    discover(s, T0, copper);
    expect(s.discoveries.map((d) => d.kind)).toEqual(['copper-seam', 'copper-seam']);
  });

  it('wood and stone come home at once as a supply cache: 20 paces of the lair at its size now', () => {
    const s = game();
    s.rooms.lair!.size = 1_000;
    s.res.wood = 0;
    const want = cacheAmount(s);
    let pace = 0;
    for (let i = 0; i < TUNING.cachePaces; i++) pace += digCost(s, 1_000 + i + 0.5, 'lair').wood;
    expect(want).toBe(Math.round(pace));
    const line = discover(s, T0, () => 0.1);
    expect(line?.kind).toBe('mushroom-wood');
    expect(s.discoveries).toHaveLength(0);
    expect(s.res.wood).toBeCloseTo(Math.min(want, capacity(s, 'wood')), 0);
    expect(s.explore.found).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { DISCOVERY_KINDS } from '../src/game/data';
import { moveDown } from '../src/game/descend';
import { hoardPaces, rawHoardValue } from '../src/game/economy';
import { exploreStep, findSize, pointsForNext } from '../src/game/expeditions';
import { ARTIFACTS, artifactWorth, ruinPoints, takeGuarded } from '../src/game/guarded';
import { newRun } from '../src/game/legacy';
import { raidOdds, raidPower, raidsOpen, sendRaid } from '../src/game/raids';
import { population } from '../src/game/rooms';
import { sendTerrorRaid, terrorRaidBlocked, terrorRaidStep, terrorTarget, terrorTripHours } from '../src/game/terror-raids';
import { deserialize, serialize } from '../src/game/save';
import { guardedTarget, guardedTargets, guardPower, snoop } from '../src/game/snoop';
import { type GameState, type Guarded, rng } from '../src/game/state';
import { advanceTo } from '../src/game/tick';
import { terrorNow, terrorSize } from '../src/game/terrors';
import { TUNING } from '../src/game/tuning';
import { H, T0, game, hatched, finishLayer } from './helpers';

/** A guarded place, and 2,000 idle kobolds. The dragon is still an egg: it has no part in this. */
function withPlace(kind: Guarded['kind'], terror = 1): GameState {
  const s = game();
  s.idle = 2_000;
  s.explore.guarded = [{ id: 50, kind, terror, ...(kind === 'vein' ? { seam: 'silver-seam' } : {}) }];
  s.nextDiscoveryId = 51;
  return s;
}

/** Raid it with everyone. */
function raid(s: GameState) {
  expect(sendTerrorRaid(s, 'guarded:50', s.idle, T0)).toBe(true);
  return terrorRaidStep(s, T0 + 10 * H, () => 0);
}

describe('snooping', () => {
  it('turns up 1 or 2 different secrets in every terror by the time it is mapped, and none count as finds', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = game();
      s.seed = seed;
      const rand = rng(s);
      while (terrorNow(s).n < 5) {
        const before = s.explore.found;
        exploreStep(s, pointsForNext(s) + 1e-6, T0, rand);
        expect(s.explore.found - before).toBeLessThanOrEqual(1);
        s.discoveries = [];
      }
      for (let n = 1; n < 5; n++) {
        const kinds = s.explore.guarded.filter((g) => g.terror === n).map((g) => g.kind);
        expect([1, 2]).toContain(kinds.length);
        expect(new Set(kinds).size).toBe(kinds.length);
      }
      expect(s.explore.found).toBe([1, 2, 3, 4].reduce((a, n) => a + terrorSize(n), 0));
    }
  });

  it('a find left be, with every place taken, turns up no secret', () => {
    const s = game();
    const at = { kind: 'copper-seam', name: 'x', left: 1, total: 1, danger: 0, n: 0, foundAt: T0, deathAcc: 0 };
    s.discoveries = Array.from({ length: TUNING.maxDiscoveries }, (_, i) => ({ ...at, id: i + 1 }));
    s.explore.found = 3;
    exploreStep(s, pointsForNext(s) + 1e-6, T0, () => 0.7);
    expect(s.explore.found).toBe(3);
    expect(s.explore.guarded).toEqual([]);
  });

  it('guards are ×1.8 stronger a terror out, and every place has a name and fears', () => {
    expect(guardPower(1)).toBe(40);
    expect(guardPower(4)).toBe(Math.round(40 * 1.8 ** 3));
    const names = new Set<string>();
    for (let terror = 1; terror <= 9; terror++)
      for (const kind of ['ruin', 'vault', 'vein'] as const) {
        const t = guardedTarget({ id: 1, kind, terror });
        names.add(t.name);
        expect(t.fears.length).toBeGreaterThan(0);
      }
    expect(names.size).toBe(27);
  });

  it('a rich vein is never a supply cache', () => {
    const s = game();
    const rand = rng(s);
    for (let i = 0; i < 200; i++) {
      s.explore.secrets = { terror: 1, left: 1, found: 0 };
      snoop(s, 1, 1, DISCOVERY_KINDS, rand);
    }
    const seams = s.explore.guarded.filter((g) => g.kind === 'vein').map((g) => DISCOVERY_KINDS.find((k) => k.id === g.seam)!);
    expect(seams.length).toBeGreaterThan(20);
    expect(seams.some((k) => k.cache)).toBe(false);
  });
});

describe('taking a guarded place', () => {
  it('a vault gives one artifact: worth on the hoard, a gem of room, and the place is gone', () => {
    const s = withPlace('vault', 3);
    const worth = rawHoardValue(s);
    const paces = hoardPaces(s);
    raid(s);
    expect(s.artifacts).toHaveLength(1);
    expect(rawHoardValue(s) - worth).toBe(artifactWorth(3));
    expect(hoardPaces(s) - paces).toBeCloseTo(1 / TUNING.hoardSpace.gemsPerPace, 9);
    expect(s.explore.guarded).toEqual([]);
    expect(terrorTarget(s, 'guarded:50')).toBeUndefined();
    expect(s.explore.lastRaid?.place).toBe('The sealed tomb');
    expect(s.legacy.beaten).not.toContain('guarded:50');
    // the dragon had no part in it
    expect(s.dragon.raided).toEqual({});
    expect(s.dragon.lastRaid).toBeNull();
    expect(raidsOpen(s)).toBe(false);
  });

  it('a band weaker than the guards is not let go', () => {
    const s = withPlace('vault');
    expect(raidOdds(s, guardedTargets(s)[0]!, 39).tooWeak).toBe(true);
    expect(sendTerrorRaid(s, 'guarded:50', 39, T0)).toBe(false);
    expect(sendTerrorRaid(s, 'guarded:50', 40, T0)).toBe(true);
    // an even fight: 30% lost, whatever the dice
    const r = terrorRaidStep(s, T0 + 10 * H, () => 0.999);
    expect(r.died).toBe(12);
    expect(s.artifacts).toHaveLength(1);
  });

  it('a band that left too weak, before that was checked, comes home with nothing and the place is still there', () => {
    const s = withPlace('vault');
    sendTerrorRaid(s, 'guarded:50', 50, T0);
    s.explore.raid!.odds = 1.1;
    const r = terrorRaidStep(s, T0 + 10 * H, () => 0);
    expect(s.explore.lastRaid?.won).toBe(false);
    expect(r.lines.join(' ')).toContain('went badly');
    expect(s.artifacts).toEqual([]);
    expect(s.explore.guarded).toHaveLength(1);
    expect(terrorRaidBlocked(s)).toBeNull();
  });

  it('only the kobolds count, whatever the dragon is or is doing', () => {
    const s = hatched(withPlace('vein'), 400);
    const t = guardedTargets(s)[0]!;
    expect(raidOdds(s, t, 30).power).toBe(raidPower(s, 30) - raidPower(s, 0));
    expect(raidOdds(s, t, 40).beats).toBe(true);
    expect(raidOdds(s, t, 39).tooWeak).toBe(true);
    expect(terrorTripHours(s, t)).toBe(TUNING.guarded.hours);
    // it can't be sent there, and a band goes while it is out
    expect(sendRaid(s, 'guarded:50', 50, T0)).toBe(false);
    expect(sendRaid(s, 'farmstead', 10, T0)).toBe(true);
    expect(sendTerrorRaid(s, 'guarded:50', 0, T0)).toBe(false);
    expect(sendTerrorRaid(s, 'guarded:50', 50, T0)).toBe(true);
    expect(s.craft.band).toBe(60);
    expect([s.idle, population(s)]).toEqual([1_940, 2_000]);
    // one band at a time
    expect(sendTerrorRaid(s, 'guarded:50', 50, T0)).toBe(false);
  });

  it('the band comes home by itself, before the egg has hatched', () => {
    const s = withPlace('ruin');
    sendTerrorRaid(s, 'guarded:50', 2_000, T0);
    expect(terrorRaidStep(s, T0 + H, () => 0).lines).toEqual([]);
    expect(s.explore.raid).not.toBeNull();
    const r = advanceTo(s, T0 + 2 * H);
    expect(s.explore.raid).toBeNull();
    expect(s.explore.lastRaid?.won).toBe(true);
    expect(r.events.join(' ')).toContain('the kobolds came back from the den with the light on');
  });

  it("a dragon's raid on a guarded place in an older save comes home as the kobolds' own", () => {
    const s = hatched(withPlace('vault'), 100);
    sendTerrorRaid(s, 'guarded:50', 60, T0);
    const raw = JSON.parse(serialize(s, T0)) as { state: GameState };
    raw.state.dragon.raid = raw.state.explore.raid;
    raw.state.dragon.lastRaid = { target: 'guarded:9', place: 'x', at: T0, won: false, loot: '', hurt: true, sent: 1, lost: 1 };
    delete (raw.state.explore as Partial<GameState['explore']>).raid;
    delete (raw.state.explore as Partial<GameState['explore']>).lastRaid;
    const back = deserialize(JSON.stringify(raw), T0);
    expect([back.dragon.raid, back.dragon.lastRaid]).toEqual([null, null]);
    expect(back.explore.lastRaid?.place).toBe('x');
    expect(population(back)).toBe(population(s));
    terrorRaidStep(back, T0 + 10 * H, () => 0);
    expect(back.artifacts).toHaveLength(1);
  });

  it('no artifact twice, and a vault with none left holds a vein', () => {
    const s = game();
    const g = (id: number): Guarded => ({ id, kind: 'vault', terror: 1 });
    const rand = rng(s);
    for (let i = 0; i < ARTIFACTS.length; i++) takeGuarded(s, g(i), T0, rand);
    expect(new Set(s.artifacts.map((a) => a.name)).size).toBe(ARTIFACTS.length);
    takeGuarded(s, g(99), T0, rand);
    expect(s.artifacts).toHaveLength(ARTIFACTS.length);
    expect(s.discoveries).toHaveLength(1);
  });

  it('a ruin gives research and a page', () => {
    const s = withPlace('ruin', 2);
    raid(s);
    expect(s.research.banked).toBe(ruinPoints(2));
    expect(Object.keys(s.legacy.lore).some((k) => k.startsWith('before'))).toBe(true);
  });

  it('a rich vein opens ×3 as rich as its own terror, even with every place taken', () => {
    const s = withPlace('vein', 2);
    s.explore.found = 40; // the explorers have gone on to terror 4
    const at = { kind: 'copper-seam', name: 'x', left: 1, total: 1, danger: 0, n: 0, foundAt: T0, deathAcc: 0 };
    s.discoveries = Array.from({ length: TUNING.maxDiscoveries }, (_, i) => ({ ...at, id: i + 1 }));
    raid(s);
    const d = s.discoveries.at(-1)!;
    expect(d.kind).toBe('silver-seam');
    expect(d.rich).toBeCloseTo(findSize(s, 2) * TUNING.guarded.veinRich, 9);
  });

  it('a raid under way there survives a save, and so do secrets and artifacts', () => {
    const s = withPlace('vault', 2);
    s.explore.secrets = { terror: 1, left: 1, found: 1, kind: 'vault' };
    s.artifacts = [{ name: 'a crystal foot', worth: 20_000, foundAt: T0 }];
    sendTerrorRaid(s, 'guarded:50', 100, T0);
    const back = deserialize(serialize(s, T0), T0);
    expect(back.explore).toEqual(s.explore);
    expect(back.artifacts).toEqual(s.artifacts);
    terrorRaidStep(back, T0 + 10 * H, () => 0);
    expect(back.artifacts).toHaveLength(2);
  });

  it('a save from before terrors loads with none of it', () => {
    const raw = JSON.parse(serialize(game(), T0)) as { state: { explore: Record<string, unknown>; artifacts?: unknown } };
    delete raw.state.explore.guarded;
    delete raw.state.explore.secrets;
    delete raw.state.artifacts;
    const back = deserialize(JSON.stringify(raw), T0);
    expect(back.explore.guarded).toEqual([]);
    expect(back.explore.secrets).toBeNull();
    expect(back.artifacts).toEqual([]);
  });

  it('nothing is kept for the next run, and moving down a depth keeps the artifacts but not the places', () => {
    const s = withPlace('vault', 2);
    s.artifacts = [{ name: 'a crystal foot', worth: 20_000, foundAt: T0 }];
    const next = newRun(structuredClone(s), T0);
    expect(next.artifacts).toEqual([]);
    expect(next.explore.guarded).toEqual([]);
    s.legacy.site = 'depths';
    s.legacy.depth = 1;
    finishLayer(s);
    // raiding out there from the Depths is fine, since that's where they were found
    expect(terrorRaidBlocked(s)).toBeNull();
    expect(moveDown(s, T0).length).toBeGreaterThan(0);
    expect(s.explore.guarded).toEqual([]);
    expect(s.artifacts).toHaveLength(1);
  });
});

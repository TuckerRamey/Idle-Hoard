import { describe, expect, it } from 'vitest';
import { DISCOVERY_KINDS } from '../src/game/data';
import { moveDown } from '../src/game/descend';
import { hoardPaces, rawHoardValue } from '../src/game/economy';
import { exploreStep, findSize, pointsForNext } from '../src/game/expeditions';
import { ARTIFACTS, artifactWorth, ruinPoints, takeGuarded } from '../src/game/guarded';
import { newRun } from '../src/game/legacy';
import { raidBlocked, raidReturn, raidTarget, sendRaid } from '../src/game/raids';
import { deserialize, serialize } from '../src/game/save';
import { guardedTarget, guardedTargets, guardPower, snoop } from '../src/game/snoop';
import { type GameState, type Guarded, rng } from '../src/game/state';
import { terrorNow, terrorSize } from '../src/game/terrors';
import { TUNING } from '../src/game/tuning';
import { H, T0, game, hatched } from './helpers';

function withPlace(kind: Guarded['kind'], terror = 1, size = 400): GameState {
  const s = hatched(game(), size);
  s.explore.guarded = [{ id: 50, kind, terror, ...(kind === 'vein' ? { seam: 'silver-seam' } : {}) }];
  s.nextDiscoveryId = 51;
  return s;
}

/** Raid it, with a roll of 0: the best luck. */
function raid(s: GameState, roll = 0) {
  expect(sendRaid(s, 'guarded:50', 0, T0)).toBe(true);
  return raidReturn(s, T0 + 10 * H, () => roll);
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
    expect(guardPower(1)).toBe(150);
    expect(guardPower(4)).toBe(Math.round(150 * 1.8 ** 3));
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
    expect(raidTarget(s, 'guarded:50')).toBeUndefined();
    expect(s.dragon.lastRaid?.place).toBe('The sealed tomb');
    expect(s.legacy.beaten).not.toContain('guarded:50');
    expect(s.dragon.cooldowns['guarded:50']).toBeUndefined();
  });

  it('losing leaves it there to try again later', () => {
    const s = withPlace('vault', 9, 60);
    const r = raid(s, 0.99);
    expect(s.dragon.lastRaid?.won).toBe(false);
    expect(r.lines.join(' ')).toContain('went badly');
    expect(s.artifacts).toEqual([]);
    const t = guardedTargets(s)[0]!;
    expect(raidBlocked(s, t, s.dragon.restUntil + 1000 * H)).toBeNull();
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
    sendRaid(s, 'guarded:50', 0, T0);
    const back = deserialize(serialize(s, T0), T0);
    expect(back.explore).toEqual(s.explore);
    expect(back.artifacts).toEqual(s.artifacts);
    raidReturn(back, T0 + 10 * H, () => 0);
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
    s.legacy.stairFound = true;
    s.dragon.size = 5_000;
    // raiding out there from the Depths is fine, since that's where they were found
    expect(raidBlocked(s, guardedTargets(s)[0]!, T0)).toBeNull();
    expect(moveDown(s, T0).length).toBeGreaterThan(0);
    expect(s.explore.guarded).toEqual([]);
    expect(s.artifacts).toHaveLength(1);
  });
});

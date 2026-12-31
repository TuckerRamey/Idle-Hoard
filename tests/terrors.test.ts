import { describe, expect, it } from 'vitest';
import { discoveryKind } from '../src/game/data';
import { exploreStep, findSize, pointsForNext } from '../src/game/expeditions';
import { deserialize, serialize } from '../src/game/save';
import { reachTerror, terrorName, terrorNow, terrorNumber, terrorPlaces, terrorSize, terrorWeight } from '../src/game/terrors';
import { TUNING } from '../src/game/tuning';
import { T0, game } from './helpers';

describe('terrors', () => {
  it('each hides finds by its area, and the next opens once they are all found', () => {
    expect([1, 2, 3, 4, 5].map(terrorSize)).toEqual([4, 12, 20, 28, 36]);
    let all = 0;
    for (let n = 1; n <= 40; n++) {
      expect(terrorNumber(all)).toBe(n);
      all += terrorSize(n);
      expect(terrorNumber(all - 1)).toBe(n);
    }
    const s = game();
    s.explore.found = 30;
    expect(terrorNow(s)).toEqual({ n: 3, name: 'the Far Tunnels', found: 14, size: 20 });
  });

  it('finds cost and hold the same within a terror, and ×1.5 more a terror out', () => {
    const s = game();
    const at = (found: number) => {
      s.explore.found = found;
      return [pointsForNext(s), findSize(s)] as const;
    };
    const near = at(0);
    expect(at(3)).toEqual(near);
    const next = at(4);
    expect(next[0] / near[0]).toBeCloseTo(TUNING.terrorRise, 9);
    expect(next[1] / near[1]).toBeCloseTo(TUNING.terrorGrowth, 9);
  });

  it('mapping one goes in the chronicle and carves its fear, only the first time ever', () => {
    const s = game();
    s.explore.found = 3;
    // a supply cache, so the find is always kept
    const r = exploreStep(s, pointsForNext(s) + 0.01, T0, () => 0.1);
    expect(terrorNow(s).n).toBe(2);
    expect(r.lines.some((l) => l.includes('They are 2 terrors out now, in the Old Workings.'))).toBe(true);
    expect(Object.keys(s.fears)).toHaveLength(1);
    expect(s.losses.died).toBe(0);
    expect(Object.keys(deserialize(serialize(s, T0), T0).fears)).toHaveLength(1);
    expect(reachTerror(s, 2, T0)).toHaveLength(1);
    expect(Object.values(s.fears)[0]!.count).toBe(1);
  });

  it('a find is named after the terror it is in', () => {
    const s = game();
    s.explore.found = 16;
    exploreStep(s, pointsForNext(s) + 0.01, T0, () => 0.8);
    expect(terrorPlaces(3).some((p) => s.discoveries[0]!.name.endsWith(p))).toBe(true);
  });

  it('copper gets rarer further out without stopping, and platinum and gems commoner', () => {
    const at = (id: string, n: number) => terrorWeight(discoveryKind(id)!, n);
    for (const id of ['copper-seam', 'silver-seam', 'platinum-seam', 'gem-vein']) expect(at(id, 1)).toBe(discoveryKind(id)!.weight);
    expect(at('copper-seam', 5) / at('copper-seam', 1)).toBeCloseTo(0.8 ** 4, 9);
    expect(at('copper-seam', 30)).toBeGreaterThan(0);
    expect(at('platinum-seam', 5)).toBeGreaterThan(at('platinum-seam', 1));
    expect(at('gem-vein', 5)).toBeGreaterThan(at('gem-vein', 1));
    expect(at('silver-seam', 5)).toBe(at('silver-seam', 1));
  });

  it('they go on past the named ones', () => {
    expect(terrorName(7)).toBe('the 7th reach');
    expect(terrorPlaces(50).length).toBeGreaterThan(0);
    expect(reachTerror(game(), 9, T0)).toHaveLength(1);
  });
});

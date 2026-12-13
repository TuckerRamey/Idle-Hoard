import { describe, expect, it } from 'vitest';
import { deepFears } from '../src/game/depths';
import { eligible, HAPPENINGS } from '../src/game/happenings';
import { newRunInDepths } from '../src/game/legacy';
import { ODDITIES } from '../src/game/oddities';
import { layout } from '../src/render/layout';
import { assign } from '../src/game/economy';
import { game, T0 } from './helpers';

const DAY = 86_400_000;
const deep = (d = 1) => {
  const s = newRunInDepths(game(), T0 + DAY, d);
  s.chief = { name: 'Snik', since: T0, perks: [], offer: [] };
  return s;
};

describe('the look of the Depths', () => {
  it('only the deep happenings happen down there, and never on the surface', () => {
    const down = eligible(deep());
    expect(down.length).toBeGreaterThan(0);
    expect(down.every((h) => h.deep)).toBe(true);
    expect(eligible(game()).some((h) => h.deep)).toBe(false);
  });

  it("deep happenings' oddities are on the shelf", () => {
    for (const h of HAPPENINGS.filter((x) => x.deep && x.oddity)) expect(ODDITIES.find((o) => o.id === h.oddity)).toBeDefined();
  });

  it('each band has its own fears for the wall', () => {
    expect(deepFears(deep(1))).toContain('the spore-fog');
    expect(deepFears(deep(10))).toContain('the heat');
  });

  it("the scene is painted in the band's palette, and repainted when the light changes", () => {
    const s = deep(4);
    for (const id in s.rooms) s.rooms[id]!.size = Math.max(s.rooms[id]!.size, 200);
    const lit = layout(s);
    expect(lit.every((b) => b.look?.band === 1)).toBe(true);
    s.idle = 60;
    assign(s, 'grove', 20);
    s.oil = 0;
    const dark = layout(s);
    expect(dark[0]!.look!.lit).toBeLessThan(1);
    expect(dark[0]!.key).not.toBe(lit[0]!.key);
    expect(layout(game()).every((b) => !b.look)).toBe(true);
  });
});

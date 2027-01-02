// Hoard pieces: what idle makers make for the hoard (plans/crafting.md 2d).
import { describe, expect, it } from 'vitest';
import { ART_IDS, artCount, artMetal, artTotal } from '../src/game/art';
import { artNow, craftCost, craftStep, ironFloor, lineStatus, nextArt, setArtOn, setLineOn } from '../src/game/craft';
import { carryPlan } from '../src/game/descend';
import { capacity, hoardPaces, hoardValue, lairUsable, rawHoardValue } from '../src/game/economy';
import { newRun } from '../src/game/legacy';
import { normalize } from '../src/game/save';
import type { GameState } from '../src/game/state';
import { emptyAdvance, mergeResult, tick } from '../src/game/tick';
import { TUNING } from '../src/game/tuning';
import { gear, game, T0 } from './helpers';

const A = TUNING.craft.art;

/** Three makers with both lines full, full stores, and a hoard of copper. */
function idle(copper = 0): GameState {
  const s = game();
  s.research.done.push('scientific-method', 'iron-sense', 'crafting-elder', 'raid-gear');
  s.crews.crafter = 3;
  s.kits = TUNING.craft.autoKits;
  s.gear.iron = TUNING.craft.autoGear;
  for (const r of ['wood', 'stone', 'iron'] as const) s.res[r] = capacity(s, r);
  s.res.copper = copper;
  return s;
}
const hoursFor = (pieces: number) => (pieces * 5) / 3 + 1e-6;

describe('hoard pieces', () => {
  it('idle makers take turns at them, and about 100 worth a maker-hour goes on the hoard', () => {
    const s = idle();
    const { wood, stone, iron } = s.res;
    const out = craftStep(s, hoursFor(3));
    expect(out.pieces).toBe(3);
    expect(s.craft.art.made).toMatchObject({ portrait: 1, idol: 1, chalice: 1 });
    expect([wood - s.res.wood, stone - s.res.stone, iron - s.res.iron]).toEqual([20, 30, 5]);
    expect(rawHoardValue(s)).toBe(1_600);
    expect(hoardPaces(s)).toBeCloseTo(3 / TUNING.hoardSpace.gemsPerPace);
    for (const [k, h] of Object.entries(A.hours) as [keyof typeof A.hours, number][]) {
      const gain = (A.worth[k] - (k === 'metal' ? A.metalWorth : 0)) / h;
      expect(gain).toBeGreaterThanOrEqual(100);
      expect(gain).toBeLessThanOrEqual(120);
    }
  });

  it('only when nothing needs making or mending, and a half-made one waits', () => {
    const s = idle();
    craftStep(s, 1);
    expect(s.craft.art.work).toBeCloseTo(3);
    s.kits -= 1;
    expect(artNow(s)).toBe(null);
    craftStep(s, 0.5);
    expect(s.craft.art.work).toBeCloseTo(3);
    expect(s.craft.lines.kits.work).toBeCloseTo(1.5);
    craftStep(s, 0.5);
    expect(s.kits).toBe(TUNING.craft.autoKits);
    expect(s.craft.art.work).toBeCloseTo(4);
    s.mending.sets = gear({ iron: 1 });
    expect(artNow(s)).toBe(null);
  });

  it('leaves the same share of wood and stone alone as iron, and skips what it is short of', () => {
    const s = idle();
    s.res.wood = s.craft.reserve * capacity(s, 'wood') + 19;
    expect(nextArt(s)).toBe('idol');
    s.res.stone = s.craft.reserve * capacity(s, 'stone') + 9;
    expect(nextArt(s)).toBe(null);
    expect(craftStep(s, 10).pieces).toBe(0);
  });

  it('never takes the iron or wood a line is waiting for', () => {
    const s = idle();
    s.gear.iron -= 1;
    s.res.iron = ironFloor(s) + craftCost('iron', s).iron - 1;
    expect(lineStatus(s, 'gear')).toMatchObject({ kind: 'waiting', short: 'iron' });
    const iron = s.res.iron;
    craftStep(s, hoursFor(6));
    expect(s.res.iron).toBe(iron);
    expect(s.craft.art.made).toMatchObject({ portrait: 3, idol: 3, chalice: 0 });
    // a line that's off isn't waiting for anything
    setLineOn(s, 'gear', false);
    s.craft.art.turn = 2;
    expect(nextArt(s)).toBe('chalice');
  });

  it('metal pieces use the metal there is most worth of, up to a tenth of the hoard', () => {
    const s = idle(30_000);
    s.res.silver = 5_000;
    s.craft.art.turn = 3;
    expect(nextArt(s)).toBe('silver');
    craftStep(s, hoursFor(1));
    expect(s.res.silver).toBe(4_880);
    expect(rawHoardValue(s)).toBe(80_600);
    craftStep(s, hoursFor(200));
    expect(artMetal(s)).toBeLessThanOrEqual(A.metalShare * rawHoardValue(s));
    expect(artMetal(s)).toBeGreaterThan(A.metalShare * rawHoardValue(s) - 2 * A.metalWorth);
    // a small hoard keeps its metal
    const small = idle(5_000);
    craftStep(small, hoursFor(8));
    expect(small.res.copper).toBe(5_000);
  });

  it('a full lair stops them, but for a metal piece that makes its own room', () => {
    const s = idle();
    s.res.copper = lairUsable(s) * TUNING.hoardSpace.piecesPerPace;
    expect(nextArt(s)).toBe('copper');
    s.res.copper += 1;
    s.craft.art.made.copper = 1e6;
    expect(nextArt(s)).toBe(null);
  });

  it('switched off, the makers rest', () => {
    const s = idle();
    setArtOn(s, false);
    expect(craftStep(s, 100)).toEqual({ pieces: 0, lines: [] });
    expect(artCount(s)).toBe(0);
  });

  it('shine works on them, they go down the stair whole, and the next run starts with none', () => {
    const s = idle();
    for (const id of ART_IDS) s.craft.art.made[id] = 2;
    expect(artTotal(s)).toBe(2 * (500 + 500 + 600 + 4 * 1_800));
    const plain = hoardValue(s);
    s.research.done.push('polishing-rags');
    expect(hoardValue(s)).toBeGreaterThan(plain);
    expect(carryPlan(s)).toMatchObject({ hoard: artTotal(s), worth: artTotal(s) });
    expect(artCount(newRun(s, T0))).toBe(0);
  });

  it('a save keeps them, and an older save starts with none and switched on', () => {
    const s = idle();
    craftStep(s, hoursFor(3) + 1);
    setArtOn(s, false);
    const raw = JSON.parse(JSON.stringify(s)) as { craft: { art?: unknown } };
    expect(normalize(raw, T0).craft.art).toEqual(s.craft.art);
    delete raw.craft.art;
    const old = normalize(raw, T0).craft.art;
    expect([old.on, old.work, old.turn, Object.values(old.made).every((n) => n === 0)]).toEqual([true, 0, 0, true]);
  });

  it('a stretch away counts them, and the chronicle tells only the first of each kind', () => {
    const s = idle();
    s.res.greens = 1e6;
    const r = tick(s, 12 * 3600);
    expect(r.pieces).toBe(artCount(s));
    expect(r.pieces).toBeGreaterThan(4);
    expect(r.events.filter((e) => /portrait of another maker/.test(e))).toHaveLength(1);
    const out = emptyAdvance(0, 0);
    mergeResult(out, r);
    mergeResult(out, r);
    expect(out.pieces).toBe(2 * r.pieces);
  });
});

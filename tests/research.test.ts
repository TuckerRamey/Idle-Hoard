import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/game/tuning';
import { assign, perWorker } from '../src/game/economy';
import { tick } from '../src/game/tick';
import {
  addPoints,
  available,
  BRANCHES,
  cancelResearch,
  inTree,
  mult,
  openResearch,
  projectCost,
  RESEARCH,
  researchDef,
  STARTING_TREE,
  startResearch,
  tierOf,
} from '../src/game/research';
import { legacyStep } from '../src/game/legacy';
import { refineStep, ratio } from '../src/game/shaman';
import { hoardValue } from '../src/game/economy';
import { game } from './helpers';

describe('the tech tree', () => {
  it('every project needs only projects that exist, and the tree has no loops', () => {
    for (const p of RESEARCH) for (const r of p.requires) expect(researchDef(r), `${p.id} needs ${r}`).toBeTruthy();
    const done = new Set<string>();
    for (let pass = 0; pass < RESEARCH.length; pass++) for (const p of RESEARCH) if (p.requires.every((r) => done.has(r))) done.add(p.id);
    expect(done.size).toBe(RESEARCH.length);
  });

  it('every project but the root sits in one of the Research tab categories', () => {
    const ids = new Set(BRANCHES.map((b) => b.id as string));
    for (const p of RESEARCH) if (p.id !== 'scientific-method') expect(ids.has(p.branch), `${p.id} is in ${p.branch}`).toBe(true);
    for (const b of BRANCHES)
      expect(
        RESEARCH.some((p) => p.branch === b.id),
        `${b.id} has projects`,
      ).toBe(true);
  });

  it('only projects whose needs are done can be picked', () => {
    const s = game();
    openResearch(s);
    expect(available(s, researchDef('moss-terraces')!)).toBe(true);
    expect(available(s, researchDef('better-cooking')!)).toBe(false);
    s.research.done.push('moss-terraces');
    expect(available(s, researchDef('better-cooking')!)).toBe(true);
  });

  it('starting a project pays its resources up front', () => {
    const s = game();
    openResearch(s);
    s.res.stone = 100;
    expect(startResearch(s, 'moss-terraces')).toBe(false);
    s.res.stone = 1000;
    expect(startResearch(s, 'moss-terraces')).toBe(true);
    expect(s.res.stone).toBe(850);
  });

  it('points made with nothing picked are saved for the next project', () => {
    const s = game();
    openResearch(s);
    addPoints(s, 3);
    expect(s.research.banked).toBe(3);
    s.res.stone = 1000;
    startResearch(s, 'moss-terraces');
    const done = addPoints(s, 1);
    expect(done.map((d) => d.id)).toEqual(['moss-terraces']);
  });

  it('saved-up research goes in as soon as a project starts, finishing it if there is enough', () => {
    const s = game();
    openResearch(s);
    s.res.stone = 1000;
    s.res.wood = 1000;
    const need = projectCost(s, researchDef('moss-terraces')!).points;
    s.research.banked = need + 4;
    expect(startResearch(s, 'moss-terraces')).toBe(true);
    expect(s.research.current).toBe(null);
    expect(s.research.done).toContain('moss-terraces');
    expect(s.research.banked).toBeCloseTo(4);
    // not enough saved: it goes in as progress
    s.research.banked = 1;
    expect(startResearch(s, 'tunnel-maps')).toBe(true);
    expect(s.research.current?.have).toBe(1);
    expect(s.research.banked).toBe(0);
  });

  it('stopping keeps the points made', () => {
    const s = game();
    openResearch(s);
    s.res.stone = 1000;
    startResearch(s, 'moss-terraces');
    addPoints(s, 2);
    cancelResearch(s);
    expect(s.research.banked).toBe(2);
  });

  it('a project costs by its tier, whatever else is done', () => {
    const s = game();
    openResearch(s);
    const shoring = researchDef('shoring')!;
    const before = projectCost(s, shoring);
    expect(before.points).toBe(shoring.points);
    s.research.done.push('moss-terraces', 'tunnel-maps');
    expect(projectCost(s, shoring)).toEqual(before);
    // siege tactics sits at tier 7: six steps of the rise
    const siege = researchDef('siege-tactics')!;
    expect(tierOf(siege)).toBe(7);
    expect(projectCost(s, siege).points).toBeCloseTo(siege.points * TUNING.tierCostRise ** 6);
    expect(projectCost(s, siege).cost.iron).toBe(Math.ceil(1500 * TUNING.tierResourceRise ** 6));
  });

  it('the starting tree is the 35 starting projects, and True names waits for it', () => {
    expect(STARTING_TREE.length).toBe(35);
    expect(STARTING_TREE.some((p) => p.id === 'true-names' || p.id === 'spiced-meat' || p.fromRun)).toBe(false);
    const s = game();
    openResearch(s);
    const names = researchDef('true-names')!;
    s.research.done.push(...STARTING_TREE.map((p) => p.id).filter((id) => id !== 'charting'));
    expect(inTree(s, names)).toBe(false);
    s.research.done.push('charting');
    legacyStep(s, s.lastTick);
    expect(inTree(s, names)).toBe(true);
    expect(available(s, names)).toBe(true);
  });

  it('bonuses that multiply stack by multiplying, so they never reach zero', () => {
    const s = game();
    s.research.done.push('fireproof-aprons');
    expect(mult(s, 'mishap')).toBe(0.5);
    s.research.done.push('better-cooking');
    expect(mult(s, 'eat')).toBeCloseTo(0.9);
    const base = perWorker(s, 'fields');
    s.research.done.push('moss-terraces');
    expect(perWorker(s, 'fields')).toBeCloseTo(base * 1.25);
  });
});

describe('shamans', () => {
  it('turn copper into silver, raising the hoard', () => {
    const s = game();
    s.research.done.push('scientific-method', 'kobold-shaman');
    s.res.copper = 10_000;
    const before = hoardValue(s);
    refineStep(s, 8000);
    expect(s.res.silver).toBeCloseTo(8000 / ratio(s));
    expect(hoardValue(s)).toBeGreaterThan(before);
  });

  it('only refine to gold and platinum after harder research', () => {
    const s = game();
    s.research.done.push('scientific-method', 'kobold-shaman');
    s.res.silver = 1000;
    s.res.copper = 0;
    refineStep(s, 1000);
    expect(s.res.gold).toBe(0);
    s.research.done.push('chanting', 'silver-to-gold');
    refineStep(s, 1000);
    expect(s.res.gold).toBeGreaterThan(0);
  });

  it('work in the shaman circle once it opens', () => {
    const s = game();
    s.idle = 2;
    expect(assign(s, 'shrine', 2)).toBe(0);
    s.research.done.push('scientific-method', 'kobold-shaman');
    expect(assign(s, 'shrine', 2)).toBe(2);
    s.res.copper = 10_000;
    s.res.greens = 1000;
    tick(s, 3600);
    expect(s.res.silver).toBeGreaterThan(0);
  });
});

describe('refining by pieces', () => {
  it('higher steps refine fewer pieces an hour', () => {
    const s = game();
    s.research.done.push('scientific-method', 'kobold-shaman', 'chanting', 'silver-to-gold', 'gold-to-platinum');
    s.res.copper = 0;
    s.res.silver = 0;
    s.res.gold = 1_000;
    refineStep(s, 1_000);
    // three steps known: the top one gets a third of the shamans' time
    expect(1_000 - s.res.gold).toBeCloseTo(TUNING.refinePieces.gold / 3, 6);
    s.res.gold = 0;
    s.res.silver = 1_000;
    refineStep(s, 1_000);
    // the gold step has nothing to work, so silver and copper split the time
    expect(1_000 - s.res.silver).toBeCloseTo(TUNING.refinePieces.silver / 2, 6);
  });
});

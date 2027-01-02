import { describe, expect, it } from 'vitest';
import {
  bandTop,
  depthDanger,
  depthDone,
  depthsStep,
  foundersNeeded,
  layerSource,
  setFounders,
  adamantiteKnown,
  seamSize,
  stairCost,
  stairStep,
} from '../src/game/depths';
import { carryPlan, loads, moveDown, stairLosses } from '../src/game/descend';
import { headHome, hoardCesrium, newRun, newRunInDepths, newRunsOpen } from '../src/game/legacy';
import { hardiness } from '../src/game/raids';
import { population } from '../src/game/rooms';
import { sitesStep } from '../src/game/sites-step';
import { normalize } from '../src/game/save';
import { TUNING } from '../src/game/tuning';
import type { GameState } from '../src/game/state';
import { game, T0 } from './helpers';

const DAY = 86_400_000;
const D = TUNING.depths;
const rand = () => 0.5;

function deep(depth = 1): GameState {
  const s = newRunInDepths(game(), T0 + DAY, depth);
  s.chief = { name: 'Snik' };
  s.dragon.hatched = true;
  return s;
}

/** Finish this layer: the stair found, the source beaten, the founding band set aside. */
function finish(s: GameState) {
  stairStep(s, stairCost(s));
  s.legacy.beaten.push(layerSource(s)!.id);
  s.idle += foundersNeeded(s);
  setFounders(s, foundersNeeded(s));
}

describe('going down', () => {
  it('a layer is finished with the stair found, the source beaten and the founding band set aside', () => {
    const s = deep(2);
    expect(stairCost(s)).toBeCloseTo(D.stairPoints * D.stairRise);
    expect(stairStep(s, stairCost(s) - 1)).toBeNull();
    expect(stairStep(s, 1)).toContain('stair');
    expect(depthDone(s)).toBe(false);
    const src = layerSource(s)!;
    expect(src.deep).toMatchObject({ big: true, slot: 1 });
    s.legacy.beaten.push(src.id);
    expect(depthDone(s)).toBe(false);
    expect(foundersNeeded(s)).toBe(D.foundingBand + 2 * D.foundingPer);
    s.idle = 100;
    const pop = population(s);
    expect(setFounders(s, 1000)).toBe(100);
    expect(population(s)).toBe(pop); // they stay, and eat
    setFounders(s, -(100 - foundersNeeded(s)));
    expect(s.legacy.founders).toBe(foundersNeeded(s));
    expect(depthDone(s)).toBe(true);
  });

  it('finishing a depth for the first time ever is a relic; one from deep enough teaches adamantite', () => {
    const s = deep(3);
    const might = hardiness(s);
    finish(s);
    expect(depthsStep(s).join()).toContain('how to make adamantite');
    expect(s.legacy.relics).toEqual([3]);
    expect(adamantiteKnown(s)).toBe(true);
    expect(depthsStep(s)).toEqual([]);
    expect(hardiness(s)).toBeCloseTo(might * D.relicMight);
    // kept by the next warren, on the surface too
    const n = newRun(s, T0 + 2 * DAY);
    expect(n.legacy.relics).toEqual([3]);
    expect(hardiness(n)).toBeGreaterThan(1);
  });

  it("finishing a depth earns a Darksight rank; Darksight cuts the Depths' danger", () => {
    const s = deep(1);
    finish(s);
    sitesStep(s, 0, rand);
    expect(s.legacy.earned).toContain('darksight');
    const before = depthDanger(s);
    s.legacy.bloodline.darksight = 2;
    expect(depthDanger(s)).toBeCloseTo(before * (1 - TUNING.adaptations.darksight[1]!));
  });

  it('moving down: everyone comes, rooms and discoveries stay behind, a few are lost on the stair', () => {
    const s = deep(1);
    s.idle = 100;
    s.crews.quarry = 10;
    s.rooms.quarry!.size = 500;
    s.discoveries.push({ id: 1, kind: 'stone-shelf', name: 'x', left: 100, total: 100, danger: 0, n: 5, foundAt: 0, deathAcc: 0 });
    finish(s);
    const lost = stairLosses(s);
    expect(lost).toBeGreaterThan(0);
    const lines = moveDown(s, T0);
    expect(lines[0]).toContain('depth 2');
    expect(s.legacy.depth).toBe(2);
    expect(s.discoveries).toEqual([]);
    expect(s.rooms.quarry!.size).toBe(TUNING.roomStart);
    expect(s.idle + s.crews.quarry).toBe(100 + 10 + 5 - lost);
    expect(s.legacy.stairFound).toBe(false);
    expect(moveDown(s, T0)).toEqual([]);
  });

  it("carrying: best worth for its weight first, with a share of the kobolds' loads for stores", () => {
    const s = deep(1);
    s.idle = 0;
    s.dragon.size = 10; // carries 10 × 40 × 2 = 800 weight
    s.res.copper = 1000;
    s.res.platinum = 500;
    s.res.wood = 5000;
    expect(loads(s).dragon).toBe(800);
    let p = carryPlan(s);
    expect(p.metals.platinum).toBe(500);
    expect(p.metals.copper).toBe(300);
    s.idle = 10; // + 10 × 100 × 2 = 2,000, a quarter for stores
    s.legacy.carryStores = 0.25;
    p = carryPlan(s);
    expect(p.metals.copper).toBe(1000);
    expect(p.stores.wood).toBeGreaterThanOrEqual(500);
  });

  it('rich seams grow with depth', () => {
    expect(seamSize(deep(4))).toBeCloseTo(1 + 4 * D.seamsSize);
  });

  it("a layer a run: a child starts on its parent's layer, or one below once the parent finished it", () => {
    expect([1, 3, 4, 6, 7].map(bandTop)).toEqual([1, 1, 4, 4, 7]);
    const s = deep(5);
    s.legacy.era = 3;
    s.legacy.gen = 2;
    s.legacy.gate = TUNING.legacy.runGates.length;
    s.legacy.bloodline = { 'fire-hardened': 2, 'webbed-feet': 2, 'rune-marked': 2 };
    s.legacy.works.gate = { era: 3, shares: [], doneRun: 1 };
    s.legacy.kogoat.evolution = 6;
    s.legacy.kogoat.foundRun = 1;
    s.legacy.nextSite = 'depths';
    const n = newRun(s, T0 + 2 * DAY);
    expect(n.legacy.site).toBe('depths');
    expect(n.legacy.depth).toBe(5);
    expect(n.legacy.line.at(-1)?.depth).toBe(5);
    finish(s);
    const m = newRun(s, T0 + 2 * DAY);
    expect(m.legacy.depth).toBe(6);
    expect(m.legacy.line.at(-1)?.cleared).toBe(true);
  });

  it('the Kogoat can always take the egg home: no gate, the cesrium kept, and an unpassed gate still to do', () => {
    const s = deep(3);
    s.legacy.gate = 1;
    s.legacy.nextSite = 'depths';
    s.legacy.peakHoard = 8_000_000;
    const points = s.legacy.points;
    expect(newRunsOpen(s)).toBe(true);
    headHome(s);
    expect(s.legacy.site).toBe('depths');
    const n = newRun(s, T0 + 2 * DAY);
    expect(n.legacy.site).toBe('old-cave');
    expect(n.legacy.points).toBeCloseTo(points + hoardCesrium(8_000_000) * (1 + 3 * D.pointsPerDepth));
    expect(n.legacy.gate).toBe(1);
    expect(newRunsOpen(n)).toBe(false);
  });

  it('saves keep the stair, the carry share and the relics', () => {
    const s = deep(2);
    s.legacy.stairPts = 12;
    s.legacy.relics = [1, 2];
    s.legacy.carryStores = 0.5;
    const b = normalize(JSON.parse(JSON.stringify(s)), T0).legacy;
    expect([b.stairPts, b.relics, b.carryStores]).toEqual([12, [1, 2], 0.5]);
  });
});

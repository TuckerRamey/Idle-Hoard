import { describe, expect, it } from 'vitest';
import { nextLineage } from '../src/game/bloodline';
import { depthDanger, depthEat, depthsOpen } from '../src/game/depths';
import { arrivalSeconds, assign, eatPerKobold } from '../src/game/economy';
import { commitCap, commitToWork, legacyCard, newRun, newRunInDepths } from '../src/game/legacy';
import { raidBlocked } from '../src/game/raids';
import { parentOf, slotCount } from '../src/game/rooms';
import { normalize } from '../src/game/save';
import { TARGETS } from '../src/game/data';
import { TUNING } from '../src/game/tuning';
import { worksOffered } from '../src/game/works';
import type { GameState } from '../src/game/state';
import { game, T0 } from './helpers';

const DAY = 86_400_000;
const D = TUNING.depths;
const LINE = { 'fire-hardened': 2, 'webbed-feet': 2, 'rune-marked': 2 };

/** An era-3 warren with the Deep gate finished, a deep line, and new runs open. */
function ready(gen = 2): GameState {
  const s = game();
  s.legacy.run = 10;
  s.legacy.era = 3;
  s.legacy.gen = gen;
  s.legacy.gate = TUNING.legacy.runGates.length;
  s.legacy.bloodline = { ...LINE };
  s.legacy.works.gate = { era: 3, shares: [], doneRun: 9 };
  s.legacy.nextSite = 'depths';
  return s;
}

describe('the Depths', () => {
  it('the Deep gate is offered from era 3 and takes 50 stone a kobold', () => {
    const s = game();
    s.legacy.era = 3;
    s.legacy.gate = TUNING.legacy.runGates.length;
    s.rooms.fields!.size = 10_000;
    s.crews.fields = 200;
    s.idle = 100;
    s.res.stone = 120;
    expect(worksOffered(s).map((w) => w.id)).toContain('gate');
    expect(commitCap(s, 'gate')).toBe(2);
    commitToWork(s, 'gate', 10);
    expect(s.legacy.committed).toBe(2);
    expect(s.res.stone).toBeCloseTo(20);
  });

  it('opens for a line with 3 adaptations at rank 2, one Fire-hardened, once the gate is done, from era 3', () => {
    const s = ready();
    expect(depthsOpen(s, 3, LINE)).toBe(true);
    expect(depthsOpen(s, 2, LINE)).toBe(false);
    expect(depthsOpen(s, 3, { ...LINE, 'fire-hardened': 1 })).toBe(false);
    expect(depthsOpen(s, 3, { 'fire-hardened': 3, 'webbed-feet': 2 })).toBe(false);
    s.legacy.works.gate!.doneRun = 0;
    expect(depthsOpen(s, 3, LINE)).toBe(false);
  });

  it("a Depths warren holds its parent's era and generation; its child counts on from there", () => {
    let s = ready(3);
    expect(nextLineage(s)).toMatchObject({ era: 3, gen: 3, deep: true });
    s = newRun(s, T0 + DAY);
    expect(s.legacy.site).toBe('depths');
    expect([s.legacy.era, s.legacy.gen]).toEqual([3, 3]);
    s.legacy.gate = TUNING.legacy.runGates.length;
    s.legacy.nextSite = 'old-cave';
    // as if from the era-3 generation-3 parent: a new era
    expect(nextLineage(s)).toMatchObject({ era: 4, gen: 1 });
  });

  it('a line that does not qualify settles in the old cave instead, one generation on', () => {
    const s = ready(2);
    s.legacy.bloodline = { 'fire-hardened': 2 };
    expect(nextLineage(s).deep).toBeUndefined();
    const n = newRun(s, T0 + DAY);
    expect(n.legacy.site).toBe('old-cave');
    expect([n.legacy.era, n.legacy.gen]).toEqual([3, 3]);
  });

  it('starts with a founding band and a brood room in its den, taking no slot; nobody wanders in', () => {
    const s = newRun(ready(), T0 + DAY);
    expect(s.idle).toBe(D.foundingBand);
    expect(s.legacy.depth).toBe(1);
    expect(s.rooms.brood).toBeTruthy();
    const old = newRun(game(), T0 + DAY);
    expect(slotCount(s)).toBe(slotCount(old));
    expect(parentOf(s, 'brood')).toBe('den');
    s.res.greens = 1e6;
    expect(arrivalSeconds(s)).toBe(Infinity);
    assign(s, 'brood', 3);
    expect(arrivalSeconds(s)).toBeCloseTo((D.broodHours * 3600) / 3);
  });

  it('danger, eating and points by depth', () => {
    const s = newRunInDepths(game(), T0 + DAY, 3);
    expect(depthDanger(s)).toBeCloseTo(D.danger * D.dangerRise ** 2);
    expect(depthEat(s)).toBeCloseTo(D.eatRise ** 2);
    const top = newRun(game(), T0 + DAY);
    expect(eatPerKobold(s) / eatPerKobold(top)).toBeCloseTo(D.eatRise ** 2);
    s.legacy.peakHoard = 1_000_000;
    top.legacy.peakHoard = 1_000_000;
    const pts = (x: GameState) => legacyCard(x).rows[0]!.points;
    expect(pts(s) / pts(top)).toBeCloseTo(1 + 3 * D.pointsPerDepth, 1);
  });

  it('no surface raids from below', () => {
    const s = newRunInDepths(game(), T0 + DAY, 1);
    s.dragon.size = 500;
    s.dragon.hatched = true;
    expect(raidBlocked(s, TARGETS[0]!, s.lastTick)).toContain('Depths');
  });

  it('saves keep the depth', () => {
    const s = newRunInDepths(game(), T0 + DAY, 6);
    expect(normalize(JSON.parse(JSON.stringify(s)), T0).legacy.depth).toBe(6);
    expect(normalize(JSON.parse(JSON.stringify(game())), T0).legacy.depth).toBe(0);
  });
});

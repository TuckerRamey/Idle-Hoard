import { describe, expect, it } from 'vitest';
import { childOf, furthestEra, nextLineage } from '../src/game/bloodline';
import { newRun } from '../src/game/legacy';
import { noteRaidWin } from '../src/game/challenges';
import { normalize } from '../src/game/save';
import { targetDef } from '../src/game/data';
import { game, T0 } from './helpers';

const DAY = 86_400_000;

/** End a run, keeping `keep` (earned this run). */
function next(s: ReturnType<typeof game>, keep?: string, t = T0) {
  if (keep) {
    s.legacy.earned = [keep];
    s.legacy.keep = keep;
  }
  return newRun(s, t + DAY);
}

describe('eras and generations', () => {
  it('three generations an era; the first warren is before the eras', () => {
    expect(childOf(0, 0)).toEqual({ era: 1, gen: 1 });
    expect(childOf(1, 1)).toEqual({ era: 1, gen: 2 });
    expect(childOf(1, 3)).toEqual({ era: 2, gen: 1 });
  });

  it('without the hourglass each warren descends from the last', () => {
    let s = game();
    expect([s.legacy.era, s.legacy.gen]).toEqual([0, 0]);
    s = next(s, 'gold-hungry');
    expect([s.legacy.era, s.legacy.gen, s.legacy.parent]).toEqual([1, 1, 1]);
    expect(s.legacy.bloodline).toEqual({ 'gold-hungry': 1 });
    s.legacy.ancestor = -1; // ignored without the hourglass
    for (let i = 0; i < 3; i++) s = next(s);
    expect([s.legacy.era, s.legacy.gen]).toEqual([2, 1]);
    expect(s.legacy.bloodline).toEqual({ 'gold-hungry': 1 });
    expect(furthestEra(s)).toBe(2);
    const e = s.legacy.line[1];
    expect([e!.era, e!.gen, e!.parent]).toEqual([1, 1, 1]);
  });

  it('the ancient keep brings the hourglass, once, and it stays', () => {
    const s = game();
    expect(targetDef('ancient-keep')).toBeTruthy();
    expect(noteRaidWin(s, 'ancient-keep', T0).some((l) => l.includes('hourglass'))).toBe(true);
    expect(s.legacy.hourglass).toBe(true);
    expect(noteRaidWin(s, 'ancient-keep', T0).some((l) => l.includes('hourglass'))).toBe(false);
    expect(next(s).legacy.hourglass).toBe(true);
  });

  it('with the hourglass a warren can descend from any past one, or start fresh', () => {
    let s = next(game(), 'gold-hungry'); // run 2: era 1 gen 1, Gold-hungry 1
    s = next(s, 'sharp-eyed'); // run 3: era 1 gen 2, Gold-hungry 1 + Sharp-eyed 1
    s = next(s, 'sharp-eyed'); // run 4: era 1 gen 3
    expect(s.legacy.bloodline).toEqual({ 'gold-hungry': 1, 'sharp-eyed': 2 });
    s.legacy.hourglass = true;
    // back to run 2's line: generation 2 of era 1, with what run 2 passed down
    s.legacy.ancestor = 2;
    expect(nextLineage(s)).toEqual({ era: 1, gen: 2, parent: 2, bloodline: { 'gold-hungry': 1, 'sharp-eyed': 1 } });
    s.legacy.ancestor = -1;
    expect(nextLineage(s)).toEqual({ era: 1, gen: 1, parent: 0, bloodline: {} });
    s.legacy.ancestor = 0;
    const n = next(s);
    expect([n.legacy.era, n.legacy.gen, n.legacy.parent]).toEqual([2, 1, 4]);
    expect(n.legacy.ancestor).toBe(0);
  });

  it('old saves: past runs and this one become era 1, one generation after another', () => {
    const line = [1, 2, 3, 4].map((run) => ({ run, chief: 'Old', size: 100, days: 3, milestones: [], points: 5 }));
    const s = normalize({ legacy: { run: 5, line } }, T0);
    expect(s.legacy.line.map((e) => [e.era, e.gen, e.parent])).toEqual([
      [1, 1, 0],
      [1, 2, 1],
      [1, 3, 2],
      [1, 3, 3],
    ]);
    expect([s.legacy.era, s.legacy.gen, s.legacy.parent]).toEqual([1, 3, 4]);
    expect(normalize({}, T0).legacy.era).toBe(0);
  });
});

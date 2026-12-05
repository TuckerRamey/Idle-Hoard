import { describe, expect, it } from 'vitest';
import { canJoin, fillSlots, joinBloodlines, joinNeedsPick, nextLineage } from '../src/game/bloodline';
import { newRun } from '../src/game/legacy';
import { normalize } from '../src/game/save';
import { game, T0 } from './helpers';

const DAY = 86_400_000;

/** A game with past warrens in the Line, the hourglass held. */
function withLine(entries: { run: number; era: number; gen: number; pass: Record<string, number> }[], here = { run: 9, era: 2, gen: 1 }) {
  const s = game();
  s.legacy.hourglass = true;
  s.legacy.line = entries.map((e) => ({ chief: 'X', size: 100, days: 3, milestones: [], points: 1, parent: 0, ...e }));
  Object.assign(s.legacy, here);
  return s;
}

describe('joining two lines', () => {
  it('opens with the hourglass once a line reaches era 2', () => {
    const s = withLine([{ run: 1, era: 1, gen: 3, pass: {} }], { run: 2, era: 1, gen: 3 });
    expect(canJoin(s)).toBe(false);
    s.legacy.era = 2;
    s.legacy.gen = 1;
    expect(canJoin(s)).toBe(true);
    s.legacy.hourglass = false;
    expect(canJoin(s)).toBe(false);
    s.legacy.hourglass = true;
    s.legacy.ancestor = -1; // a fresh line can't join
    expect(canJoin(s)).toBe(false);
  });

  it('sits one generation below the deeper, keeping the higher rank of shared traits', () => {
    const s = withLine([
      { run: 3, era: 1, gen: 3, pass: { 'gold-hungry': 2, 'fire-hardened': 1 } },
      { run: 6, era: 2, gen: 2, pass: { 'gold-hungry': 1, 'sharp-eyed': 1 } },
    ]);
    s.legacy.ancestor = 3;
    s.legacy.join = 6;
    const n = nextLineage(s);
    expect([n.era, n.gen, n.parent, n.parent2]).toEqual([2, 3, 3, 6]);
    expect(n.bloodline).toEqual({ 'gold-hungry': 2, 'fire-hardened': 1, 'sharp-eyed': 1 });
    // joining with itself is one line
    s.legacy.join = 3;
    expect(nextLineage(s).parent2).toBeUndefined();
  });

  it('too many traits: the highest ranks fill the slots unless the player picks', () => {
    const joined = joinBloodlines({ 'magpie-eyed': 3, 'gold-hungry': 1, 'sharp-eyed': 1 }, { 'silver-tongued': 2, 'gold-hungry': 2 });
    expect(joinNeedsPick(joined)).toBe(true);
    expect(Object.keys(fillSlots(joined, null)).sort()).toEqual(['gold-hungry', 'magpie-eyed', 'silver-tongued']);
    const picked = fillSlots(joined, ['gold-hungry', 'magpie-eyed']);
    expect(picked).toEqual({ 'gold-hungry': 2, 'magpie-eyed': 3 });
    // the cap holds whatever is picked
    expect(Object.keys(fillSlots(joined, Object.keys(joined))).length).toBe(3);
  });

  it("a pair that can't share a line can't both come along", () => {
    const joined = joinBloodlines({ gills: 1 }, { 'lava-blooded': 2 });
    expect(joinNeedsPick(joined)).toBe(true);
    expect(fillSlots(joined, null)).toEqual({ 'lava-blooded': 2 });
    expect(fillSlots(joined, ['gills', 'lava-blooded'])).toEqual({ gills: 1 });
  });

  it('this warren can be one of the two, and the Line keeps both parents', () => {
    const s = withLine([{ run: 4, era: 1, gen: 2, pass: { 'webbed-feet': 1 } }], { run: 9, era: 2, gen: 1 });
    s.legacy.bloodline = { 'rune-marked': 1 };
    s.legacy.join = 4;
    const n = newRun(s, T0 + DAY);
    expect([n.legacy.era, n.legacy.gen, n.legacy.parent, n.legacy.parent2]).toEqual([2, 2, 9, 4]);
    expect(n.legacy.bloodline).toEqual({ 'rune-marked': 1, 'webbed-feet': 1 });
    expect(n.legacy.join).toBe(0);
    const after = newRun(n, T0 + 2 * DAY);
    expect(after.legacy.line.at(-1)?.parent2).toBe(4);
    // and it survives a save
    const back = normalize(JSON.parse(JSON.stringify(after)), T0);
    expect(back.legacy.line.at(-1)?.parent2).toBe(4);
  });
});

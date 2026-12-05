// Keys to deep kobold knowledge: each opens one more tier of research, kept for good.
import { describe, expect, it } from 'vitest';
import { deepestTier, inTree, keysHeld, openResearch, researchDef } from '../src/game/research';
import { newRun } from '../src/game/legacy';
import { TUNING } from '../src/game/tuning';
import { game, T0 } from './helpers';

describe('keys to deep kobold knowledge', () => {
  it('open one tier each, in order, and stay with the line', () => {
    const s = game();
    openResearch(s);
    expect(keysHeld(s)).toBe(0);
    expect(deepestTier(s)).toBe(TUNING.openTiers);
    // a true form alone isn't enough: key 2 counts once key 1 is held
    s.legacy.bestiary.push('sun');
    expect(keysHeld(s)).toBe(0);
    s.legacy.milestones.push('research:tree');
    expect(keysHeld(s)).toBe(2);
    expect(deepestTier(s)).toBe(TUNING.openTiers + 2);
    const next = newRun(s, T0 + 86_400_000);
    expect(keysHeld(next)).toBe(2);
  });

  it('True names and Hoard lore wait for the first key', () => {
    const s = game();
    s.legacy.run = 5;
    openResearch(s);
    expect(inTree(s, researchDef('true-names')!)).toBe(false);
    expect(inTree(s, researchDef('hoard-lore')!)).toBe(false);
    s.legacy.milestones.push('research:tree');
    expect(inTree(s, researchDef('true-names')!)).toBe(true);
    expect(inTree(s, researchDef('hoard-lore')!)).toBe(true);
  });
});

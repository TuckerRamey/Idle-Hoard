import { describe, expect, it } from 'vitest';
import { appeal } from '../src/game/economy';
import { exploreStep } from '../src/game/expeditions';
import { newRun } from '../src/game/legacy';
import { LORE, loreCount, loreFromExplorers, loreFromRaid, loreText, lorePage } from '../src/game/lore';
import { normalize } from '../src/game/save';
import { rng } from '../src/game/state';
import { game, T0 } from './helpers';

const DAY = 86_400_000;

describe('lore pages', () => {
  it('the tower gives its pages one a win, in order, then nothing', () => {
    const s = game();
    for (let i = 1; i <= 7; i++) {
      const lines = loreFromRaid(s, 'wizard-tower', T0 + i, rng(s));
      expect(lines[0]).toContain(lorePage(`wizard-${i}`)!.name);
      expect(s.legacy.lore[`wizard-${i}`]).toBeTruthy();
    }
    expect(loreFromRaid(s, 'wizard-tower', T0 + 8, rng(s))).toEqual([]);
    expect(loreCount(s)).toBe(7);
  });

  it('the keep gives its own chapter; small places give nothing', () => {
    const s = game();
    loreFromRaid(s, 'ancient-keep', T0, rng(s));
    expect(Object.keys(s.legacy.lore)).toEqual(['keep-1']);
    expect(loreFromRaid(s, 'farmstead', T0, rng(s))).toEqual([]);
    expect(loreFromRaid(s, 'hamlet', T0, rng(s))).toEqual([]);
  });

  it('one scourge page an era, from a town; the first warren counts as era 1', () => {
    const s = game();
    expect(s.legacy.era).toBe(0);
    expect(loreFromRaid(s, 'village', T0, rng(s)).length).toBe(1);
    expect(s.legacy.lore['scourge-1']).toBeTruthy();
    expect(loreFromRaid(s, 'market-town', T0, rng(s))).toEqual([]);
    s.legacy.era = 3;
    s.legacy.run = 9;
    loreFromRaid(s, 'walled-city', T0, rng(s));
    expect(loreText(s, lorePage('scourge-3')!)).toContain('There are now 9 dragons');
    // the count is kept from when it was found
    s.legacy.run = 20;
    expect(loreText(s, lorePage('scourge-3')!)).toContain('There are now 9 dragons');
  });

  it('explorer pages need their count in a run', () => {
    const s = game();
    s.oddities['map-scraps'] = { count: 4, firstAt: T0 };
    expect(loreFromExplorers(s, 'map-scraps', T0)).toEqual([]);
    s.oddities['map-scraps'].count = 5;
    expect(loreFromExplorers(s, 'map-scraps', T0).length).toBe(1);
    s.oddities['statue-nose'] = { count: 1, firstAt: T0 };
    expect(loreFromExplorers(s, 'statue-nose', T0).length).toBe(1);
    expect(loreFromExplorers(s, 'lost-boots', T0)).toEqual([]);
  });

  it('explorer finds can carry a page', () => {
    const s = game();
    s.oddities['map-scraps'] = { count: 4, firstAt: T0 };
    // every roll at 0: the oddity roll passes and lands on map scraps, 1 of them
    const r = exploreStep(s, 1, T0, () => 0);
    expect(s.oddities['map-scraps'].count).toBe(5);
    expect(s.legacy.lore['before-map']).toBeTruthy();
    expect(r.lines.some((l) => l.includes('The map, put together'))).toBe(true);
  });

  it('pages are kept across runs and through a save', () => {
    let s = game();
    loreFromRaid(s, 'wizard-tower', T0, rng(s));
    s = newRun(s, T0 + DAY);
    expect(s.legacy.lore['wizard-1']?.run).toBe(1);
    const back = normalize(JSON.parse(JSON.stringify(s)), T0 + DAY);
    expect(back.legacy.lore['wizard-1']).toEqual(s.legacy.lore['wizard-1']);
    // old saves: no lore
    const old = JSON.parse(JSON.stringify(s));
    delete old.legacy.lore;
    old.legacy.lore = undefined;
    expect(normalize(old, T0 + DAY).legacy.lore).toEqual({});
  });

  it('pages add no appeal and nothing to the shelf', () => {
    const s = game();
    const before = appeal(s);
    for (let i = 0; i < LORE.length; i++) loreFromRaid(s, 'wizard-tower', T0, rng(s));
    expect(appeal(s)).toEqual(before);
    expect(Object.keys(s.oddities)).toEqual([]);
  });
});

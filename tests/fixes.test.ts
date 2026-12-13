// Tests for the fixes from the December review: each one pins a bug that was
// found so it can't come back.
import { describe, expect, it } from 'vitest';
import { assign } from '../src/game/economy';
import { advanceTo } from '../src/game/tick';
import { discover, discoveryStep } from '../src/game/expeditions';
import { deserialize, serialize } from '../src/game/save';
import { rng, type Discovery } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { aOrAn, aRoom, bareRoom, ordinal } from '../src/game/words';
import { placeName, TARGETS } from '../src/game/data';
import { game, H, hatched, T0 } from './helpers';

function place(over: Partial<Discovery> = {}): Discovery {
  return {
    id: 1,
    kind: 'copper-seam',
    name: 'Copper seam under the Drip',
    left: 1000,
    total: 1000,
    danger: 0,
    n: 0,
    foundAt: T0,
    deathAcc: 0,
    ...over,
  };
}

describe('review fixes', () => {
  it('a warren that came from no ancestor (-1) keeps that through a save', () => {
    const s = game();
    s.legacy.ancestor = -1;
    expect(deserialize(serialize(s, T0), T0).legacy.ancestor).toBe(-1);
  });

  it('a clock set back a little credits nothing, and setting it forward again pays the time only once', () => {
    const s = game();
    advanceTo(s, T0 + 2 * H);
    const earned = s.totalEarned;
    const r = advanceTo(s, T0 + 2 * H - 5 * 60_000);
    expect(r.credited).toBe(0);
    expect(s.lastTick).toBe(T0 + 2 * H);
    expect(s.totalEarned).toBe(earned);
  });

  it('a clock set back a long way credits nothing and counts on from the new time, instead of stalling', () => {
    const s = game();
    advanceTo(s, T0 + 2 * H);
    const r = advanceTo(s, T0 + H);
    expect(r.credited).toBe(0);
    expect(s.lastTick).toBe(T0 + H);
    expect(advanceTo(s, T0 + H + 60_000).credited).toBe(60);
  });

  it('rooms already told about stay told after a save', () => {
    const s = game();
    s.told = ['grove'];
    expect(deserialize(serialize(s, T0), T0).told).toEqual(['grove']);
  });

  it('an older save with no told list treats rooms with workers as told', () => {
    const s = game();
    s.idle = 3;
    assign(s, 'grove', 2);
    const raw = JSON.parse(serialize(s, T0));
    delete raw.state.told;
    const back = deserialize(JSON.stringify(raw), T0);
    expect(back.told).toContain('grove');
  });

  it('two discoveries with the same id are given different ids on load', () => {
    const s = game();
    s.discoveries = [place({ id: 3 }), place({ id: 3, name: 'Copper seam by the Pool' })];
    s.nextDiscoveryId = 4;
    const back = deserialize(serialize(s, T0), T0);
    const ids = back.discoveries.map((d) => d.id);
    expect(new Set(ids).size).toBe(2);
    expect(back.nextDiscoveryId).toBeGreaterThan(Math.max(...ids));
  });

  it('a kit is not used up on a find the warren has no room to keep', () => {
    const s = game();
    s.kits = 2;
    s.discoveries = Array.from({ length: TUNING.maxDiscoveries }, (_, i) => place({ id: i + 1 }));
    s.nextDiscoveryId = TUNING.maxDiscoveries + 1;
    const rand = rng(s);
    for (let i = 0; i < 20; i++) discover(s, T0, rand);
    expect(s.kits).toBe(2);
    expect(s.discoveries.length).toBe(TUNING.maxDiscoveries);
  });

  it('gems from a vein that find no room on the hoard are counted as left behind', () => {
    const s = hatched(game(), 100_000);
    s.discoveries = [place({ kind: 'gem-vein', name: 'Gem vein under the Drip', left: 50, total: 50, n: 10 })];
    const r = discoveryStep(s, 10, T0, rng(s));
    expect(r.gems).toBe(0);
    expect(r.gemsLost).toBeGreaterThan(0);
  });

  it('deaths owed at a place nobody works any more do not fall on the next kobolds sent', () => {
    const s = game();
    const d = place({ n: 1, danger: 5, deathAcc: 0 });
    s.discoveries = [d];
    discoveryStep(s, 1, T0, rng(s));
    expect(d.n).toBe(0);
    expect(d.deathAcc).toBeLessThan(1);
  });

  it('writes the little words right', () => {
    expect(aOrAn('iron seam')).toBe('an iron seam');
    expect(aOrAn('copper seam')).toBe('a copper seam');
    expect(aRoom('Ash pits')).toBe('ash pits');
    expect(aRoom('The watch')).toBe('the watch');
    expect(aRoom('Archive')).toBe('an archive');
    expect(bareRoom('The watch')).toBe('watch');
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 111].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '111th',
    ]);
    expect(TARGETS.map(placeName).filter((n) => /^(the|a|an) /i.test(n))).toEqual([]);
  });
});

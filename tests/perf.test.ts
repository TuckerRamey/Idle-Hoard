// A day away must be cheap to work through, and the scene cheap to build.
import { describe, expect, it } from 'vitest';
import { advanceTo, emptyAdvance, mergeResult } from '../src/game/economy';
import { buildScene, sceneKey } from '../src/render/scene';
import { game, H, T0 } from './helpers';
import { simulate } from './sim-player';

describe('performance', () => {
  it('a full day away works through quickly for a big warren', () => {
    const s = simulate(5, 3600).state;
    const t = performance.now();
    advanceTo(s, s.lastTick + 24 * H);
    expect(performance.now() - t).toBeLessThan(2000);
    // the 5-day simulation that sets the warren up isn't what's timed, and takes about 3 s
    // on its own on a slow runner: give the test room so only the day away is measured
  }, 20_000);

  it('a long absence in slices adds up the same as in one go', () => {
    const a = game();
    const b = game();
    a.newcomer = b.newcomer = 'auto';
    advanceTo(a, T0 + 6 * H);
    const total = emptyAdvance(0, 0);
    for (let i = 1; i <= 12; i++) mergeResult(total, advanceTo(b, T0 + i * 0.5 * H));
    expect(b.res.copper).toBeCloseTo(a.res.copper, 0);
    expect(b.dragon.size).toBeCloseTo(a.dragon.size, 5);
  });

  it('the scene is the same for the same moment, and draws the egg then the dragon', () => {
    const s = game();
    const a = buildScene(s, T0);
    const b = buildScene(s, T0);
    expect(sceneKey(b.bands, b.ops)).toBe(sceneKey(a.bands, a.ops));
    expect(a.ops.some((o) => o.sprite === 'egg')).toBe(true);
    s.dragon.hatched = true;
    s.dragon.size = 250;
    expect(buildScene(s, T0).ops.some((o) => o.sprite === 'adult-dragon')).toBe(true);
  });
});

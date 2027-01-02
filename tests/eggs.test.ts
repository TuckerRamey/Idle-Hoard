import { describe, expect, it } from 'vitest';
import { deepRaidStep } from '../src/game/deep-raids';
import { deepPlaces } from '../src/game/depths';
import { moveDown } from '../src/game/descend';
import { beds } from '../src/game/economy';
import { eggCap, eggRoom, hatchWaiting } from '../src/game/eggs';
import { newRunInDepths } from '../src/game/legacy';
import { takeLoot, targetLoot } from '../src/game/raids';
import { population } from '../src/game/rooms';
import { exportSave, importSave, normalize } from '../src/game/save';
import type { GameState } from '../src/game/state';
import { advanceTo } from '../src/game/tick';
import { game, H, T0, finishLayer } from './helpers';

/** A warren in the buried city's second lap, where a raid leaves a dozen or more eggs, with this many beds free. */
function city(free: number): GameState {
  const s = newRunInDepths(game(), T0, 19);
  s.chief = { name: 'Snik', since: T0, perks: [], offer: [] };
  s.dragon.hatched = true;
  s.dragon.size = 1200;
  s.rooms.den!.size = 4000;
  s.lastTick = T0;
  s.idle += beds(s) - population(s) - free;
  return s;
}
const found = (s: GameState) => Math.floor(targetLoot(s, deepPlaces(s)[0]!).eggs ?? 0);
const raid = (s: GameState) => takeLoot(s, deepPlaces(s)[0]!, () => 0.5);

describe('kobold eggs', () => {
  it('all hatch while there are beds', () => {
    const s = city(300);
    const was = population(s);
    expect(found(s)).toBeGreaterThan(12);
    expect(raid(s)).toContain('hatched on the way home');
    expect(population(s)).toBe(was + found(s));
    expect(s.eggs).toBe(0);
  });

  it('with some beds, those hatch and the rest wait', () => {
    const s = city(10);
    const said = raid(s);
    expect(population(s)).toBe(beds(s));
    expect(s.eggs).toBe(Math.min(found(s) - 10, eggCap(s)));
    expect(said).toContain('10 hatched on the way home');
    expect(said).toContain('waiting for a bed');
  });

  it('past what the den can keep warm, they stay behind and weigh nothing', () => {
    const s = city(0);
    for (let i = 0; i < 20; i++) raid(s);
    expect(s.eggs).toBe(eggCap(s));
    expect(eggRoom(s)).toBe(0);
    expect(raid(s)).toContain('left behind');
    expect(population(s)).toBe(beds(s));
  });

  it('a warren over its beds loses nobody, and hatches nothing', () => {
    const s = city(-50);
    const was = population(s);
    raid(s);
    expect(hatchWaiting(s)).toBe(0);
    expect(population(s)).toBe(was);
  });

  it('waiting eggs hatch as beds come free', () => {
    const s = city(0);
    s.eggs = 30;
    s.idle -= 12;
    expect(hatchWaiting(s)).toBe(12);
    expect(s.eggs).toBe(18);
    s.rooms.den!.size += 1000;
    advanceTo(s, T0 + 60_000);
    expect(s.eggs).toBe(0);
  });

  it('deep raids beaten off at home never fill a warren past its beds', () => {
    const s = city(20);
    s.dragon.size = 5000; // sure to win
    for (let i = 1; i <= 30; i++) {
      s.deepRaid = { at: T0 + i * H, warned: true };
      deepRaidStep(s, T0 + i * H, () => 0.1);
      hatchWaiting(s);
      expect(population(s)).toBeLessThanOrEqual(beds(s));
    }
    expect(s.eggs).toBeGreaterThan(0);
  });

  it('come along down the stair, and are kept in saves', () => {
    const s = city(0);
    s.eggs = 7;
    expect(importSave(exportSave(s, T0), T0).eggs).toBe(7);
    // saves from before eggs could wait
    expect(normalize({ ...s, eggs: undefined }, T0).eggs).toBe(0);
    finishLayer(s);
    expect(moveDown(s, T0).length).toBeGreaterThan(0);
    expect(s.eggs).toBe(7);
  });
});

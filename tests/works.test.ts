import { describe, expect, it } from 'vitest';
import { assign, eatPerKobold, fieldsFree, food, roomMult } from '../src/game/economy';
import { commitCap, commitCost, commitToWork, newRun } from '../src/game/legacy';
import { slotCount } from '../src/game/rooms';
import { changeBlocked } from '../src/game/room-actions';
import { keysHeld } from '../src/game/research';
import { normalize } from '../src/game/save';
import { TUNING } from '../src/game/tuning';
import { eraWork, workActive, worksOffered } from '../src/game/works';
import type { GameState } from '../src/game/state';
import { game, T0 } from './helpers';

const DAY = 86_400_000;

/** A warren in era 1 with new runs open, `fields` field kobolds and `idle` idle ones. */
function warren(fields = 60, idle = 100, era = 1): GameState {
  const s = game();
  s.legacy.era = era;
  s.legacy.gen = 1;
  s.legacy.gate = TUNING.legacy.runGates.length;
  s.rooms.fields!.size = 10_000;
  s.crews.fields = fields;
  s.idle = idle;
  s.res.greens = 0;
  return s;
}

describe('grand works', () => {
  it('a committed kobold costs half a kobold of greens more than before (1.5× instead of its own food)', () => {
    const s = warren();
    expect(commitCost(s)).toBeCloseTo(0.5 * eatPerKobold(s));
    const f = food(s);
    const spare = f.made - f.wanted;
    expect(commitCap(s)).toBe(Math.min(100, Math.floor(spare / commitCost(s))));
    const before = f.wanted;
    commitToWork(s, 'larder', 10);
    expect(food(s).wanted).toBeCloseTo(before + 10 * commitCost(s));
    expect(s.idle).toBe(90);
    expect(s.legacy.committed).toBe(10);
  });

  it('only from era 1, with new runs open, and no more than spare greens cover', () => {
    expect(worksOffered(warren(60, 100, 0))).toEqual([]);
    const closed = warren();
    closed.legacy.gate = 0;
    expect(commitCap(closed)).toBe(0);
    const s = warren(60, 100);
    const cap = commitCap(s);
    expect(cap).toBeLessThan(100);
    expect(commitToWork(s, 'larder', 1000).length).toBeGreaterThan(0);
    expect(s.legacy.committed).toBe(cap);
    expect(commitCap(s)).toBe(0);
  });

  it("the first commit picks the era's work; the other stays on offer later", () => {
    const s = warren();
    expect(worksOffered(s).map((w) => w.id)).toEqual(['larder', 'tunnel']);
    commitToWork(s, 'tunnel', 5);
    expect(eraWork(s)?.id).toBe('tunnel');
    expect(worksOffered(s).map((w) => w.id)).toEqual(['tunnel']);
    expect(commitToWork(s, 'larder', 5)).toEqual([]);
    s.legacy.era = 2;
    expect(worksOffered(s).map((w) => w.id)).toEqual(['larder']);
  });

  it('finished once the era has the total and enough warrens at the minimum; works from the next warren', () => {
    let s = warren(200, 300);
    commitToWork(s, 'larder', 60);
    for (let i = 0; i < 2; i++) {
      s = newRun(s, T0 + DAY * (i + 1));
      expect(s.legacy.line.at(-1)?.work?.n).toBe(i === 0 ? 60 : 30);
      Object.assign(s, { idle: 300 });
      s.crews.fields = 200;
      s.rooms.fields!.size = 10_000;
      s.legacy.gate = TUNING.legacy.runGates.length;
      expect(s.legacy.era).toBe(1);
      const lines = commitToWork(s, 'larder', 30);
      if (i === 0) expect(lines.length).toBe(1);
      else expect(lines.at(-1)).toContain('great larder');
    }
    // 60 + 30 + 30 = 120 from three warrens with 30+
    expect(s.legacy.works.larder!.doneRun).toBe(s.legacy.run);
    expect(workActive(s, 'larder')).toBe(false);
    expect(keysHeld(s)).toBe(0); // keys count in order; key 3 waits for keys 1 and 2
    const eat = eatPerKobold(s);
    s = newRun(s, T0 + DAY * 5);
    expect(workActive(s, 'larder')).toBe(true);
    expect(eatPerKobold(s)).toBeCloseTo(eat * TUNING.works.larderEat);
    expect(s.legacy.committed).toBe(0);
  });

  it('a warren short of the minimum adds to the total but not to the warren count', () => {
    const s = warren(200, 300);
    s.legacy.works.larder = {
      era: 1,
      shares: [
        { run: 1, chief: 'A', n: 100 },
        { run: 2, chief: 'B', n: 30 },
      ],
      doneRun: 0,
    };
    s.legacy.run = 3;
    commitToWork(s, 'larder', 29);
    expect(s.legacy.works.larder.doneRun).toBe(0);
    commitToWork(s, 'larder', 1);
    expect(s.legacy.works.larder.doneRun).toBe(3);
  });

  it("the fields keep enough workers while kobolds are committed, and can't be swapped", () => {
    const s = warren(60, 100);
    expect(fieldsFree(s)).toBe(60);
    commitToWork(s, 'larder', 20);
    const free = fieldsFree(s);
    expect(free).toBeGreaterThan(0);
    expect(free).toBeLessThan(60);
    expect(Math.abs(assign(s, 'fields', -60))).toBe(free);
    expect(assign(s, 'fields', -1)).toBe(0);
    const f = food(s);
    expect(f.made).toBeGreaterThanOrEqual(f.wanted - 1e-9);
    s.res.wood = s.res.stone = 1e6;
    delete s.rooms.pens;
    expect(changeBlocked(s, 'pens', 'fields')).toContain('grand work');
  });

  it('the long tunnel: exploring faster, a slot, and a discovery in each new warren', () => {
    let s = warren();
    s.legacy.works.tunnel = { era: 1, shares: [], doneRun: s.legacy.run };
    const slots = slotCount(s);
    const m = roomMult(s, 'expedition');
    s = newRun(s, T0 + DAY);
    expect(slotCount(s)).toBe(slots + 1);
    expect(roomMult(s, 'expedition')).toBeCloseTo(m * TUNING.works.tunnelExplore);
    expect(s.discoveries.length).toBe(1);
  });

  it('old saves have no works; saves keep them', () => {
    const s = warren();
    commitToWork(s, 'tunnel', 7);
    const back = normalize(JSON.parse(JSON.stringify(s)), T0);
    expect(back.legacy.works.tunnel!.shares).toEqual([{ run: 1, chief: 'Snik', n: 7 }]);
    expect(back.legacy.committed).toBe(7);
    const old = JSON.parse(JSON.stringify(s));
    delete old.legacy.works;
    delete old.legacy.committed;
    const o = normalize(old, T0);
    expect(o.legacy.works).toEqual({});
    expect(o.legacy.committed).toBe(0);
  });
});

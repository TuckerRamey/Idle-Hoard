import { describe, expect, it } from 'vitest';
import { assign, roomOutput } from '../src/game/economy';
import { eligibleMoments, idleMoment, idleMomentChance, IDLE_MOMENTS } from '../src/game/idle-moments';
import { openResearch } from '../src/game/research';
import { game, H, hatched, T0 } from './helpers';

const rng = (seq: number[]) => {
  let i = 0;
  return () => seq[i++ % seq.length]!;
};

function withKogoat(s = hatched(game())) {
  s.legacy.run = 3;
  s.legacy.kogoat.foundRun = 2;
  s.oddities.kogoat = { count: 1, firstAt: T0 };
  return s;
}

describe('idle moments', () => {
  it('only happen once hatched and home', () => {
    const s = game();
    expect(eligibleMoments(s)).toEqual([]);
    expect(idleMomentChance(s, 1)).toBe(0);
    expect(idleMoment(s, T0, Math.random)).toBe(null);
    hatched(s);
    expect(idleMomentChance(s, 1)).toBeGreaterThan(0);
    s.dragon.raid = { target: 'farm', until: T0 + H } as never;
    expect(eligibleMoments(s)).toEqual([]);
    expect(idleMomentChance(s, 1)).toBe(0);
  });

  it('the feud needs the Kogoat about, and not buried', () => {
    const s = hatched(game());
    expect(eligibleMoments(s).some((m) => m.needsKogoat)).toBe(false);
    withKogoat(s);
    expect(eligibleMoments(s).some((m) => m.kind === 'kogoat')).toBe(true);
    s.kogoat.buriedUntil = T0 + H;
    expect(eligibleMoments(s, T0).some((m) => m.needsKogoat)).toBe(false);
  });

  it('teaching needs a lab', () => {
    const s = hatched(game());
    expect(eligibleMoments(s).some((m) => m.kind === 'teach')).toBe(false);
    openResearch(s);
    expect(eligibleMoments(s).some((m) => m.kind === 'teach')).toBe(true);
  });

  it('adds a chronicle line, and counting can find a little copper', () => {
    const s = hatched(game());
    const before = s.chronicle.length;
    const copper = s.res.copper;
    const def = IDLE_MOMENTS.find((m) => m.id === 'count-higher')!;
    const pool = eligibleMoments(s);
    const kinds = [...new Set(pool.map((m) => m.kind))];
    const of = pool.filter((m) => m.kind === 'count');
    const m = idleMoment(s, T0, rng([kinds.indexOf('count') / kinds.length, of.indexOf(def) / of.length]));
    expect(m?.id).toBe('count-higher');
    expect(s.chronicle.length).toBe(before + 1);
    expect(s.chronicle.at(-1)!.text).toContain('counted the hoard twice');
    expect(s.res.copper).toBeGreaterThan(copper);
    expect(s.res.copper - copper).toBeLessThan(10); // a few coins, no more
  });

  it("a story gives the lab a little research, a couple of minutes' worth", () => {
    const s = hatched(game());
    openResearch(s);
    s.idle = 5;
    assign(s, 'lab', 5);
    const def = IDLE_MOMENTS.find((m) => m.id === 'teach-naps')!;
    const pool = eligibleMoments(s);
    const kinds = [...new Set(pool.map((m) => m.kind))];
    const of = pool.filter((m) => m.kind === 'teach');
    const banked = s.research.banked;
    idleMoment(s, T0, rng([kinds.indexOf('teach') / kinds.length, of.indexOf(def) / of.length]));
    expect(s.research.banked - banked).toBeCloseTo((roomOutput(s, 'lab', T0) * def.researchSeconds!) / 3600, 6);
  });

  it('fills in the Chief, and every line reads clean', () => {
    const s = withKogoat();
    openResearch(s);
    for (let i = 0; i < 60; i++) idleMoment(s, T0, Math.random);
    for (const e of s.chronicle) expect(e.text).not.toMatch(/[{}]/);
  });
});

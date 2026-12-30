import { describe, expect, it } from 'vitest';
import { GEMS } from '../src/game/data';
import { addGem, appeal, arrivalSeconds, generalMult, lairUsable, roomMult, store } from '../src/game/economy';
import { discoveryStep } from '../src/game/expeditions';
import { eligible } from '../src/game/happenings';
import { keepsakeLevel, keepsakeMult, togglePack } from '../src/game/keepsakes';
import { kogoatActive, kogoatBuried, kogoatRoomBonus, kogoatText, METALS, pileGems, pileGemWorth, pilePaces } from '../src/game/kogoat';
import { kogoatStep, nextSecret } from '../src/game/kogoat-step';
import { newRun } from '../src/game/legacy';
import { RESEARCH } from '../src/game/research';
import { deserialize, serialize } from '../src/game/save';
import { refineStep } from '../src/game/shaman';
import type { GameState } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { game, H, hatched, T0 } from './helpers';

const K = TUNING.kogoat;

/** A warren in its third run where the Kogoat was found in the second. */
function oddGoat(): GameState {
  const s = hatched(game(), 100);
  s.legacy.run = 3;
  s.legacy.kogoat.foundRun = 2;
  s.oddities.kogoat = { count: 1, firstAt: T0 };
  return s;
}

/** Run the Kogoat's own business for `hours`, an hour at a time. */
function goatHours(s: GameState, hours: number, from = T0, rand = () => 0.5): string[] {
  const out: string[] = [];
  for (let h = 1; h <= hours; h++) out.push(...kogoatStep(s, from + h * H, rand));
  return out;
}

describe('keepsakes', () => {
  it('need a slot, come along to the next warren, and level up each time', () => {
    const s = hatched(game(), 200);
    s.oddities['map-scraps'] = { count: 3, firstAt: T0 };
    expect(togglePack(s, 'map-scraps')).toBe(false);
    s.legacy.ranks.keepsake = 1;
    expect(togglePack(s, 'map-scraps')).toBe(true);
    const next = newRun(s, T0 + 10 * H);
    expect(next.oddities['map-scraps']?.count).toBe(3);
    expect(keepsakeLevel(next, 'map-scraps')).toBe(1);
    expect(keepsakeMult(next, 'explore')).toBeCloseTo(1.04);
    // found again in a run it didn't come along to: level 0
    const after = newRun(next, T0 + 20 * H);
    after.oddities['map-scraps'] = { count: 1, firstAt: T0 };
    expect(keepsakeLevel(after, 'map-scraps')).toBe(0);
    expect(after.legacy.keepsakes.levels['map-scraps']).toBe(1);
  });

  it('cost 10 points and twice as much for each slot after', () => {
    const s = game();
    const cost = () =>
      Math.ceil(
        TUNING.boosts.keepsake.cost * TUNING.boosts.keepsake.rise ** ((s.legacy.ranks.keepsake ?? 0) + (s.legacy.bought.keepsake ?? 0)),
      );
    expect(cost()).toBe(10);
    s.legacy.ranks.keepsake = 2;
    expect(cost()).toBe(40);
  });
});

describe('the Kogoat', () => {
  it('only wanders in from the second run on, and only once ever', () => {
    const s = game();
    s.idle = 5;
    expect(eligible(s).some((h) => h.id === 'goat')).toBe(false);
    s.legacy.run = 2;
    expect(eligible(s).some((h) => h.id === 'goat')).toBe(true);
    s.legacy.kogoat.foundRun = 2;
    expect(eligible(s).some((h) => h.id === 'goat')).toBe(false);
  });

  it('starts behaving oddly in the run after it is found, and comes along by itself', () => {
    const s = hatched(game(), 200);
    s.legacy.run = 2;
    s.legacy.kogoat.foundRun = 2;
    s.oddities.kogoat = { count: 1, firstAt: T0 };
    expect(kogoatActive(s)).toBe(false);
    const next = newRun(s, T0 + 10 * H);
    expect(next.oddities.kogoat).toBeTruthy();
    expect(kogoatActive(next)).toBe(true);
    expect(next.legacy.keepsakes.came).not.toContain('kogoat');
  });

  it('takes 5% of every metal as it comes in, all kinds at once, with no cap from the hoard', () => {
    const s = oddGoat();
    s.rooms.lair!.size = 10_000;
    const usable = lairUsable(s);
    for (const m of METALS) expect(store(s, m, 1_000)).toBeCloseTo(1_000);
    for (const m of METALS) {
      expect(s.res[m]).toBeCloseTo(1_000 * (1 - K.takeShare));
      expect(s.legacy.kogoat.pile[m]).toBeCloseTo(1_000 * K.takeShare);
    }
    // it takes lair space, and what was earned still counts in full
    expect(lairUsable(s)).toBeLessThan(usable);
    expect(s.totalEarned).toBeCloseTo(1_111_000);
    expect(appeal(s)).toBeGreaterThan(0);
    // nothing leaves the hoard itself
    const had = s.res.copper;
    goatHours(s, 100);
    expect(s.res.copper).toBe(had);
  });

  it('takes nothing before the run after it was found, and nothing that does not fit in the lair', () => {
    const s = oddGoat();
    s.legacy.kogoat.foundRun = 3;
    s.rooms.lair!.size = 10_000;
    store(s, 'copper', 1_000);
    expect(s.legacy.kogoat.pile.copper).toBe(0);
    s.legacy.kogoat.foundRun = 2;
    s.rooms.lair!.size = 1;
    expect(store(s, 'copper', 1e9)).toBe(0);
    expect(s.legacy.kogoat.pile.copper).toBe(0);
  });

  it('takes its share of what the shamans refine', () => {
    const s = oddGoat();
    s.rooms.lair!.size = 10_000;
    s.research.done.push(...RESEARCH.filter((p) => p.effects.some((e) => e.kind === 'unlock' && e.what === 'silver')).map((p) => p.id));
    s.res.copper = 100_000;
    refineStep(s, 1_000);
    const p = s.legacy.kogoat.pile;
    expect(p.silver).toBeGreaterThan(0);
    expect(p.silver / (p.silver + s.res.silver)).toBeCloseTo(K.takeShare);
    expect(p.copper).toBe(0);
  });

  it('takes whole gems, never more than 5% of the worth that came in', () => {
    const s = oddGoat();
    s.rooms.lair!.size = 10_000;
    let came = 0;
    for (let i = 0; i < 2_000; i++) {
      const g = GEMS[i % 4]!;
      addGem(s, g.id);
      came += g.value;
      expect(pileGemWorth(s)).toBeLessThanOrEqual(came * K.takeShare + 1e-6);
    }
    expect(pileGemWorth(s)).toBeGreaterThan(came * K.takeShare - 500);
    // one great gem doesn't fill the pile
    const before = pileGemWorth(s);
    addGem(s, 'star-diamond');
    expect(pileGemWorth(s)).toBe(before);
    const all = Object.values(s.gems).reduce((a, n) => a + n, 0) + pileGems(s);
    expect(all).toBe(2_001);
  });

  it('says on the shelf what it takes, and stops saying it when it is done', () => {
    const s = oddGoat();
    expect(kogoatText(s)).toContain('It takes 5% of the copper, silver, gold, platinum and gems that come in');
    s.legacy.kogoat.evolution = 4;
    expect(kogoatText(s)).toContain('It takes 5% of the gems that come in');
    s.legacy.kogoat.evolution = 5;
    expect(kogoatText(s)).not.toContain('It takes');
  });

  it('leaves a metal alone once it has buried itself in it', () => {
    const s = oddGoat();
    s.rooms.lair!.size = 10_000;
    s.legacy.kogoat.pile.copper = K.buryPieces;
    goatHours(s, 1);
    expect(kogoatBuried(s, T0 + H)).toBe(true);
    store(s, 'copper', 1_000);
    store(s, 'silver', 1_000);
    expect(s.legacy.kogoat.pile.copper).toBe(K.buryPieces);
    expect(s.legacy.kogoat.pile.silver).toBeCloseTo(50);
    s.legacy.kogoat.evolution = 5;
    s.kogoat.buriedUntil = 0;
    for (const m of METALS) store(s, m, 1_000);
    addGem(s, 'quartz');
    expect(pileGems(s)).toBe(0);
    expect(s.legacy.kogoat.pile.platinum).toBe(0);
  });

  it('buries itself in gems by their worth', () => {
    const s = oddGoat();
    s.legacy.kogoat.evolution = 4;
    s.legacy.kogoat.pile.gems = { sapphire: 3 };
    expect(nextSecret(s)).toEqual({ burial: 'gems', need: K.buryGems, have: 9_000 });
    s.legacy.kogoat.pile.gems = { sapphire: 4 };
    expect(goatHours(s, 1).join(' ')).toMatch(/pile of gems/);
  });

  it('buries itself once its pile has enough, comes out changed, and only once a run', () => {
    const s = oddGoat();
    s.legacy.kogoat.pile.copper = K.buryPieces;
    s.legacy.kogoat.pile.silver = K.buryPieces;
    const lines = goatHours(s, 1);
    expect(lines.join(' ')).toMatch(/pile of copper/);
    goatHours(s, K.buryHours + 1);
    expect(s.legacy.kogoat.evolution).toBe(1);
    // the silver secret has to wait for the next run
    goatHours(s, 5, T0 + 30 * H);
    expect(s.legacy.kogoat.evolution).toBe(1);
    const next = newRun(s, T0 + 100 * H);
    goatHours(next, K.buryHours + 2, T0 + 100 * H);
    expect(next.legacy.kogoat.evolution).toBe(2);
  });

  it('makes the room it is in work better', () => {
    const s = oddGoat();
    s.kogoat.room = 'fields';
    const before = roomMult(s, 'quarry');
    expect(kogoatRoomBonus(s, 'fields')).toBeCloseTo(K.roomBonus);
    expect(roomMult(s, 'fields')).toBeGreaterThan(before);
    s.kogoat.room = 'den';
    const wait = arrivalSeconds(s);
    s.kogoat.room = 'pens';
    expect(arrivalSeconds(s)).toBeGreaterThanOrEqual(wait);
  });

  it('stares down one death once it is silver-eyed', () => {
    const s = oddGoat();
    s.legacy.kogoat.evolution = 2;
    s.kogoat.stare = 1;
    s.discoveries.push({
      id: 1,
      kind: 'copper-seam',
      name: 'Copper seam by the Black Pool',
      left: 1e6,
      total: 1e6,
      danger: 10,
      n: 2,
      foundAt: T0,
      deathAcc: 1.5,
    });
    const r = discoveryStep(s, 0.0001, T0, () => 0);
    expect(r.died).toBe(0);
    expect(r.lines.join(' ')).toMatch(/Kogoat/);
    expect(s.kogoat.stare).toBe(0);
  });

  it('digs out a new lair to fit its pile', () => {
    const s = oddGoat();
    s.legacy.kogoat.pile.copper = 5_000_000;
    const next = newRun(s, T0 + 10 * H);
    expect(lairUsable(next)).toBeGreaterThanOrEqual(K.digExtra - 1e-6);
    expect(pilePaces(next)).toBeCloseTo(500);
  });

  it('gets a little better at everything with each change', () => {
    const s = oddGoat();
    const a = generalMult(s);
    s.legacy.kogoat.evolution = 3;
    expect(generalMult(s)).toBeCloseTo((a * (1 + K.allBase + 3 * K.allPer)) / (1 + K.allBase));
  });

  it('survives a save', () => {
    const s = oddGoat();
    s.legacy.kogoat.pile.copper = 123;
    s.legacy.kogoat.pile.gems = { ruby: 2 };
    s.legacy.kogoat.gemsOwed = 40;
    s.legacy.kogoat.evolution = 2;
    s.kogoat.room = 'lab';
    s.legacy.keepsakes.levels['map-scraps'] = 2;
    const back = deserialize(serialize(s, T0), T0);
    expect(back.legacy.kogoat.pile.copper).toBe(123);
    expect(back.legacy.kogoat.pile.gems).toEqual({ ruby: 2 });
    expect(back.legacy.kogoat.gemsOwed).toBe(40);
    const next = newRun(back, T0 + 10 * H);
    expect(next.legacy.kogoat.pile).toEqual(back.legacy.kogoat.pile);
    expect(next.legacy.kogoat.gemsOwed).toBe(40);
    expect(back.legacy.kogoat.evolution).toBe(2);
    expect(back.kogoat.room).toBe('lab');
    expect(back.legacy.keepsakes.levels['map-scraps']).toBe(2);
  });

  it('keeps the pile from a save made before it took a share of what comes in', () => {
    const s = oddGoat();
    s.legacy.kogoat.pile = { copper: 30_000, silver: 700, gold: 0, platinum: 0, gems: {} };
    const raw = JSON.parse(serialize(s, T0));
    delete raw.state.legacy.kogoat.gemsOwed;
    const back = deserialize(JSON.stringify(raw), T0);
    expect(back.legacy.kogoat.pile).toEqual(s.legacy.kogoat.pile);
    expect(back.legacy.kogoat.gemsOwed).toBe(0);
    // already past the new amount: it buries itself straight away
    goatHours(back, 1);
    expect(kogoatBuried(back, T0 + H)).toBe(true);
  });

  it('in an old save, one already on the shelf counts as found this run', () => {
    const s = game();
    s.oddities.kogoat = { count: 1, firstAt: T0 };
    const raw = JSON.parse(serialize(s, T0));
    delete raw.state.legacy.kogoat;
    delete raw.state.kogoat;
    const back = deserialize(JSON.stringify(raw), T0);
    expect(back.legacy.kogoat.foundRun).toBe(1);
    expect(kogoatActive(back)).toBe(false);
  });
});

describe('the Kogoat of Ages', () => {
  it('buries itself in the hourglass sand once it is the Hoard-Goat and the hourglass is on the hoard', async () => {
    const { kogoatOfAges } = await import('../src/game/kogoat');
    const s = oddGoat();
    s.legacy.kogoat.evolution = 5;
    expect(goatHours(s, 30).some((l) => l.includes('hourglass'))).toBe(false);
    s.legacy.hourglass = true;
    const lines = goatHours(s, 2);
    expect(lines.some((l) => l.includes('hourglass'))).toBe(true);
    const later = goatHours(s, K.buryHours + 2, T0 + 3 * H);
    expect(later.some((l) => l.includes('Kogoat of Ages'))).toBe(true);
    expect(s.legacy.kogoat.evolution).toBe(6);
    expect(kogoatOfAges(s)).toBe(true);
  });

  it('leads a fresh line with no gifts into any era reached, once per era', async () => {
    const { agesEras } = await import('../src/game/kogoat');
    const { nextLineage } = await import('../src/game/bloodline');
    const s = oddGoat();
    s.legacy.kogoat.evolution = 6;
    s.legacy.era = 3;
    s.legacy.gen = 2;
    s.legacy.bloodline = { 'gold-hungry': 2 };
    expect(agesEras(s, 3)).toEqual([1, 2, 3]);
    s.legacy.agesEra = 3;
    expect(nextLineage(s)).toEqual({ era: 3, gen: 1, parent: 0, bloodline: {}, ages: true });
    const next = newRun(s, T0 + 10 * H);
    expect([next.legacy.era, next.legacy.gen]).toEqual([3, 1]);
    expect(next.legacy.bloodline).toEqual({});
    expect(next.legacy.kogoat.agesUsed).toEqual([3]);
    expect(agesEras(next, 3)).toEqual([1, 2]);
    // used up for era 3: picking it again falls back to the usual descent
    next.legacy.agesEra = 3;
    expect(nextLineage(next).ages).toBeUndefined();
  });
});

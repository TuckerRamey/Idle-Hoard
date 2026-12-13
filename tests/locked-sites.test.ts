// The locked sites (plan section 2): the volcano and the sky peak, and the
// adaptations that can't share a line.
import { describe, expect, it } from 'vitest';
import { arrivalBoost, assign, beds, digRate, perWorker, roomMult } from '../src/game/economy';
import { danger, mineRate } from '../src/game/expeditions';
import { keepableAdapt } from '../src/game/forms';
import { newRun, siteOpen } from '../src/game/legacy';
import { tripHours } from '../src/game/raids';
import { settle, slotRooms } from '../src/game/rooms';
import { clashes } from '../src/game/sites';
import { sitesStep } from '../src/game/sites-step';
import { targetDef } from '../src/game/data';
import type { Discovery } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { game, hatched, T0 } from './helpers';

const S = TUNING.sites;
const on = (site: string, era = 2) => {
  const s = game();
  s.legacy.era = era;
  s.legacy.gen = 1;
  settle(s, site);
  return s;
};
const seam = (): Discovery => ({
  id: 1,
  kind: 'copper-seam',
  name: 'x',
  left: 100,
  total: 100,
  danger: 0.01,
  n: 0,
  foundAt: T0,
  deathAcc: 0,
});

describe('locked sites open only to a line carrying their trait at rank 2', () => {
  it('the volcano needs Fire-hardened 2, the sky peak Silver-tongued 2', () => {
    const s = game();
    expect(siteOpen(s, 'volcano', 2, { 'fire-hardened': 1 })).toBe(false);
    expect(siteOpen(s, 'volcano', 2, { 'fire-hardened': 2 })).toBe(true);
    expect(siteOpen(s, 'sky-peak', 2, { 'silver-tongued': 2 })).toBe(true);
    expect(siteOpen(s, 'sky-peak', 2, {})).toBe(false);
  });

  it("the send-off checks the next warren's bloodline", () => {
    const s = game();
    s.legacy.era = 1;
    s.legacy.gen = 1;
    s.legacy.bloodline = { 'fire-hardened': 1 };
    s.legacy.earned = ['fire-hardened'];
    s.legacy.keepAdapt = 'fire-hardened';
    s.legacy.nextSite = 'volcano';
    const next = newRun(s, T0 + 86_400_000);
    expect(next.legacy.site).toBe('volcano');
    expect(slotRooms(next).map((r) => r.id)).toEqual(['ash-garden', 'lava-grubs', 'charcoal-pits', 'obsidian-quarry', 'expedition']);
  });
});

describe('the volcano', () => {
  it('fewer greens, more meat, charcoal, richer and deadlier seams', () => {
    const v = on('volcano');
    const c = game();
    expect(perWorker(v, 'ash-garden') / roomMult(c, 'fields')).toBeCloseTo(18 * S.volcanoGreens);
    expect(perWorker(v, 'lava-grubs') / roomMult(c, 'pens')).toBeCloseTo(16 * S.volcanoMeat);
    expect(perWorker(v, 'charcoal-pits') / roomMult(v, 'charcoal-pits')).toBe(15);
    expect(mineRate(v, seam())).toBeCloseTo(mineRate(c, seam()) * S.volcanoSeams);
    expect(danger(v, seam())).toBeCloseTo(danger(c, seam()) * S.volcanoSeamDanger);
  });

  it('a quake buries a few kobolds', () => {
    const v = on('volcano');
    v.idle = 10;
    const lines = sitesStep(v, 1, () => 0);
    expect(v.idle).toBe(10 - S.quakeKills[0]);
    expect(lines.join()).toMatch(/volcano shook/);
  });

  it('Lava-blooded speeds digging; Platinum makes a Magma dragon here', () => {
    const s = game();
    const c = game();
    s.legacy.bloodline = { 'lava-blooded': 2 };
    for (const x of [s, c]) {
      x.idle = 10;
      assign(x, 'den', 10);
    }
    expect(digRate(s, 'den')).toBeCloseTo(digRate(c, 'den') * TUNING.adaptations['lava-blooded'][1]!);
    const m = hatched(on('volcano'), TUNING.ancientSize);
    m.dragon.form = 'platinum';
    sitesStep(m, 0, () => 0.99);
    expect(m.dragon.trueForm).toBe('magma');
  });
});

describe('the sky peak', () => {
  it('a cold den, faster arrivals, short raids, an eyrie', () => {
    const p = hatched(on('sky-peak'), 100);
    const c = hatched(game(), 100);
    expect(beds(p)).toBe(Math.floor(beds(c) * S.skyBeds));
    expect(arrivalBoost(p)).toBeCloseTo(arrivalBoost(c) * S.skyArrivals);
    const t = targetDef('village')!;
    expect(tripHours(p, t)).toBeCloseTo(tripHours(c, t) * S.skyTrips);
    p.rooms.eyrie!.size = 200;
    p.idle = 10;
    assign(p, 'eyrie', 10);
    expect(tripHours(p, t)).toBeCloseTo(tripHours(c, t) * S.skyTrips * (1 - S.eyrie.cap));
  });

  it('the goal is the walled city; a Cloud dragon needs no raid lost', () => {
    const p = hatched(on('sky-peak'), TUNING.ancientSize);
    p.dragon.wins['walled-city'] = 1;
    p.dragon.raided['walled-city'] = 1;
    p.dragon.form = 'gold';
    sitesStep(p, 0, () => 0.99);
    expect(p.legacy.earned).toContain('storm-born');
    expect(p.dragon.trueForm).toBe('cloud');
    const lost = hatched(on('sky-peak'), TUNING.ancientSize);
    lost.dragon.form = 'gold';
    lost.dragon.raided.village = 2;
    lost.dragon.wins.village = 1;
    sitesStep(lost, 0, () => 0.99);
    expect(lost.dragon.trueForm).toBeNull();
    const storm = hatched(on('sky-peak'), TUNING.ancientSize);
    storm.dragon.form = 'silver';
    sitesStep(storm, 0, () => 0.99);
    expect(storm.dragon.trueForm).toBe('storm');
  });
});

describe("adaptations that can't share a line", () => {
  it('Gills and Lava-blooded, Storm-born and Darksight', () => {
    expect(clashes({ gills: 1 }, 'lava-blooded')).toBe('gills');
    expect(clashes({ darksight: 1 }, 'storm-born')).toBe('darksight');
    expect(clashes({ 'fire-hardened': 1 }, 'lava-blooded')).toBeNull();
    const s = game();
    s.legacy.earned = ['storm-born'];
    s.legacy.bloodline = { darksight: 1 };
    expect(keepableAdapt(s)).toEqual([]);
  });
});

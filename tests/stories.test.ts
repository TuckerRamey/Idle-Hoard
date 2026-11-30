import { describe, expect, it } from 'vitest';
import { assign, tick } from '../src/game/economy';
import { discover } from '../src/game/expeditions';
import { nameKobold, namedIn } from '../src/game/named';
import { rng } from '../src/game/state';
import { STORIES, storyStep } from '../src/game/stories';
import { TUNING } from '../src/game/tuning';
import { game, T0 } from './helpers';

describe('work stories', () => {
  it('every room with a seat but the lab has its own', () => {
    for (const room of ['den', 'fields', 'pens', 'grove', 'quarry', 'expedition', 'shrine']) expect(STORIES[room]?.length).toBe(4);
  });

  it('come once per so many worker-hours, name farmers and give a burst of greens', () => {
    const s = game();
    s.idle = 10;
    s.rooms.fields.size = 500;
    assign(s, 'fields', 10);
    s.res.greens = 500;
    const r = tick(s, TUNING.stories.hours * 3600 * 0.5); // 10 farmers × 25 hours = 5 stories
    const told = r.events.filter((l) => /moss|slug/i.test(l));
    expect(told.length).toBeGreaterThanOrEqual(4);
    expect(told.join(' ')).toMatch(/\+[\d,]+ greens/);
    expect(namedIn(s, 'fields').length).toBeGreaterThan(0);
    expect(namedIn(s, 'fields')[0].traits.length).toBeGreaterThanOrEqual(1);
  });

  it('a named kobold there can get the story instead, and nobody dies', () => {
    const s = game();
    s.crews.quarry = 5;
    s.rooms.quarry.size = 500;
    const k = nameKobold(s, 'quarry', 'Test', '', T0, () => 0.5)!;
    let n = 0;
    // seeded so it can't fail by chance (Math.random sometimes never picked this kobold)
    const rand = rng(s);
    for (let i = 0; i < 40; i++) n += storyStep(s, 'quarry', TUNING.stories.hours, T0, rand, () => '').length;
    expect(n).toBe(40);
    expect(s.crews.quarry + namedIn(s, 'quarry').length).toBe(5);
    expect(k.history.length).toBeGreaterThan(0);
  });
});

describe('Pathfinders', () => {
  it('a find names an explorer only some of the time', () => {
    const s = game();
    s.crews.expedition = 50;
    s.rooms.lab.size = 1;
    for (let i = 0; i < 20; i++) discover(s, T0, Math.random);
    // seats are few early, but well under one name per find
    expect(namedIn(s, 'expedition').length).toBeLessThan(10);
  });

  it('names spread: a room with names already is less likely to get the next', () => {
    const s = game();
    s.crews.expedition = 10;
    nameKobold(s, 'expedition', 'Pathfinder', '', T0, () => 0.1);
    // rand 0.2 is under the share, but not under the share split two ways
    s.explore.points = 0;
    discover(s, T0, () => 0.2);
    expect(namedIn(s, 'expedition').length).toBe(1);
  });
});

describe("the den's elder", () => {
  it("doesn't dig, and makes the warren more appealing", async () => {
    const { appeal, digRate } = await import('../src/game/economy');
    const s = game();
    s.crews.den = 1;
    const before = appeal(s);
    const k = nameKobold(s, 'den', 'Test', '', T0, () => 0.5)!;
    expect(digRate(s, 'den')).toBeGreaterThan(0); // not an elder yet: digs like anyone
    k.elderSince = T0;
    expect(digRate(s, 'den')).toBe(0);
    expect(appeal(s)).toBeCloseTo(before * (1 + TUNING.elderBase));
  });
});

describe('the All step', () => {
  it('moves every crowd kobold in or out, leaving named ones', async () => {
    const { assign } = await import('../src/game/economy');
    const { assignDiscovery } = await import('../src/game/expeditions');
    const s = game();
    s.idle = 12;
    expect(assign(s, 'fields', Infinity)).toBe(12);
    nameKobold(s, 'fields', 'Test', '', T0, () => 0.5);
    expect(assign(s, 'fields', -Infinity)).toBe(-11);
    expect(s.crews.fields).toBe(0);
    expect(namedIn(s, 'fields').length).toBe(1);
    s.discoveries.push({ id: 1, kind: 'copper-seam', name: 'x', left: 10, total: 10, danger: 0, n: 0, foundAt: T0, deathAcc: 0 });
    expect(assignDiscovery(s, 1, Infinity)).toBe(11);
    expect(assignDiscovery(s, 1, -Infinity)).toBe(-11);
  });
});

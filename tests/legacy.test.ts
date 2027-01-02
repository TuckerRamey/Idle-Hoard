import { buyRank, failChallenge, hoardCesrium, legacyCard, legacyStep, newRun, newRunsOpen, runGateText } from '../src/game/legacy';
import { describe, expect, it } from 'vitest';
import { beds, digRate, hoardValue, roomMult, shine } from '../src/game/economy';
import { population } from '../src/game/rooms';
import { assignDiscovery } from '../src/game/expeditions';
import { advanceTo } from '../src/game/tick';
import { growRate } from '../src/game/dragon-step';
import { eggShine, heirloomTier, nextHeirTiers, pendingRank, rank, rankCost } from '../src/game/heirlooms';
import { raidBlocked, raidPower, raidReturn, sendRaid } from '../src/game/raids';
import { available, projectCost, researchDef, startResearch, addPoints, openResearch, timesDone } from '../src/game/research';
import { deserialize, serialize } from '../src/game/save';
import { targetDef } from '../src/game/data';
import { TUNING } from '../src/game/tuning';
import { game, H, hatched, T0 } from './helpers';

/** As if a new warren started: the heirlooms take their next tier, and this run's milestones count as earlier ones. */
function settle(s: ReturnType<typeof game>) {
  s.legacy.heirTiers = nextHeirTiers(s);
  s.legacy.reached = [];
}

/** Win a raid against a place outright. */
function win(s: ReturnType<typeof game>, target: string, t = T0) {
  s.dragon.restUntil = 0;
  s.dragon.cooldowns = {};
  // big enough to be let go, whatever the place
  const size = s.dragon.size;
  s.dragon.size = 1e5;
  expect(sendRaid(s, target, 0, t)).toBe(true);
  s.dragon.size = size;
  s.dragon.raid!.odds = 1;
  return raidReturn(s, t + H, () => 0.5);
}

describe('new runs', () => {
  it('open with the egg stolen back from the village, and the egg makes the hoard shine', () => {
    const s = hatched(game(), 300);
    s.res.copper = 1_000_000;
    expect(newRunsOpen(s)).toBe(false);
    const worth = hoardValue(s);
    const r = win(s, 'village');
    expect(r.lines.join(' ')).toMatch(/egg/);
    expect(newRunsOpen(s)).toBe(true);
    // the egg works from the next warren
    expect(heirloomTier(s, 'egg')).toBe(0);
    expect(heirloomTier(s, 'egg', true)).toBe(1);
    expect(hoardValue(s)).toBeCloseTo(worth);
    settle(s);
    expect(shine(s)).toBeCloseTo(TUNING.legacy.egg.shine[1]!);
    expect(hoardValue(s)).toBeGreaterThan(worth * 1.4);
    // a second win doesn't count twice
    win(s, 'village', T0 + 100 * H);
    expect(heirloomTier(s, 'egg')).toBe(1);
    expect(s.legacy.points).toBe(TUNING.legacy.milestonePoints);
  });

  it('each raid milestone raises the egg a tier, up to platinum, but only one a run', () => {
    const s = hatched(game(), 300);
    for (const t of ['village', 'market-town', 'dwarf-hold', 'wizard-tower']) win(s, t);
    expect(heirloomTier(s, 'egg', true)).toBe(1);
    // the rest wait for later warrens, one a run
    for (let run = 1; run <= 4; run++) {
      settle(s);
      expect(heirloomTier(s, 'egg')).toBe(run);
    }
    settle(s);
    expect(heirloomTier(s, 'egg')).toBe(4);
    expect(eggShine(s)).toBe(5);
    const before = raidPower(s, 0);
    win(s, 'kings-castle');
    expect(eggShine(s)).toBe(5); // the crown waits for the next warren too
    settle(s);
    expect(eggShine(s)).toBeCloseTo(1 + 4 * (1 + TUNING.legacy.crown));
    expect(raidPower(s, 0)).toBeGreaterThan(before);
  });

  it('a new run keeps milestones, legacy and the fear wall, and starts the rest over', () => {
    const s = hatched(game(), 280);
    s.res.copper = 3_000_000;
    s.totalEarned = 3_000_000;
    s.fears['pitchforks'] = { count: 3, firstAt: T0, where: 'Farmstead' };
    win(s, 'village');
    s.legacy.peakHoard = 27_000_000;
    const card = legacyCard(s);
    expect(card.total).toBeCloseTo(30, 0);
    const next = newRun(s, T0 + 14 * 24 * H, 'peaceful');
    expect(next.legacy.run).toBe(2);
    expect(next.legacy.record).toBe(280);
    expect(next.legacy.milestones).toContain('raid:village');
    expect(next.legacy.points).toBeCloseTo(s.legacy.points + card.total);
    expect(next.legacy.line).toHaveLength(1);
    expect(next.legacy.line[0]!.days).toBe(14);
    expect(next.fears.pitchforks!.count).toBe(3);
    expect(next.chief).toBeNull();
    expect(next.dragon.hatched).toBe(false);
    expect(next.res.copper).toBe(0);
    expect(next.legacy.challenge).toEqual({ id: 'peaceful', status: 'on' });
    expect(shine(next)).toBeCloseTo(1.5);
  });

  it('lineage research appears from its run and is priced flat', () => {
    const s = hatched(game(), 30);
    openResearch(s);
    s.research.done.push('kobold-shaman');
    const rags = researchDef('polishing-rags')!;
    expect(available(s, rags)).toBe(false);
    s.legacy.run = 2;
    expect(available(s, rags)).toBe(true);
    const flat = projectCost(s, rags).points;
    s.research.done.push('shoring', 'bunk-beds', 'moss-terraces');
    expect(projectCost(s, rags).points).toBe(flat);
    s.res.copper = 100_000;
    expect(startResearch(s, 'polishing-rags')).toBe(true);
    addPoints(s, 1000);
    expect(shine(s)).toBeCloseTo(1.15);
  });

  it('Hoard lore repeats, costing more each round', () => {
    const s = hatched(game(), 30);
    s.legacy.run = 5;
    openResearch(s);
    s.research.done.push('platinum-leaf');
    s.res.platinum = 1e6;
    const lore = researchDef('hoard-lore')!;
    // tier 8: it needs the first key, a finished starting tree
    expect(available(s, lore)).toBe(false);
    s.legacy.milestones.push('research:tree');
    const first = projectCost(s, lore);
    for (let i = 0; i < 3; i++) {
      expect(startResearch(s, 'hoard-lore')).toBe(true);
      addPoints(s, 1e6);
    }
    expect(timesDone(s, 'hoard-lore')).toBe(3);
    expect(projectCost(s, lore).points).toBeCloseTo(first.points * TUNING.legacy.loreRise ** 3);
    expect(shine(s)).toBeCloseTo(1.3 * 1.05 ** 3); // with Platinum leaf
  });
});

describe("the Chieftain's legacy", () => {
  it('boosts cost more each rank and stop at their most', () => {
    const s = game();
    s.legacy.points = 1000;
    expect(rankCost(s, 'den')).toBe(10);
    expect(buyRank(s, 'den')).toBe(true);
    expect(rankCost(s, 'den')).toBe(Math.ceil(10 * TUNING.legacy.rankRise));
    for (let i = 0; i < 10; i++) buyRank(s, 'den');
    // bought ranks wait for the next warren
    expect(rank(s, 'den')).toBe(0);
    expect(pendingRank(s, 'den')).toBe(TUNING.boosts.den.max);
    expect(rankCost(s, 'den')).toBeNull();
    s.legacy.milestones.push('raid:market-town');
    const next = newRun(s, T0);
    expect(rank(next, 'den')).toBe(TUNING.boosts.den.max);
    expect(pendingRank(next, 'den')).toBe(0);
    expect(next.rooms.den!.size).toBe(TUNING.denStart + TUNING.boosts.den.each * TUNING.boosts.den.max);
  });

  it('start boosts shape the next warren', () => {
    const s = hatched(game(), 100);
    s.legacy.milestones.push('raid:market-town');
    s.legacy.ranks = { band: 2, stores: 1, den: 2, friend: 1 };
    const next = newRun(s, T0);
    expect(next.rooms.den!.size).toBe(TUNING.denStart + 50);
    expect(next.res.wood).toBe(TUNING.startStock.wood + 1000);
    next.chief = null;
    const before = population(next);
    // foundWarren is what the Chief panel calls
    // (imported lazily so the test reads like the game)
    return import('../src/game/economy').then(({ foundWarren }) => {
      foundWarren(next, { name: 'Vix' });
      expect(population(next) - before).toBe(TUNING.startKobolds + 6);
      expect(growRate(next)).toBeCloseTo(TUNING.growPerHour * 1.2);
    });
  });

  it('cesrium comes from the biggest the hoard got this run, by a cube root', () => {
    const s = hatched(game(), 100);
    s.res.copper = 8_000_000;
    legacyStep(s, T0);
    expect(s.legacy.peakHoard).toBe(8_000_000);
    s.res.copper = 1_000; // spending never lowers it
    legacyStep(s, T0);
    expect(s.legacy.peakHoard).toBe(8_000_000);
    expect(hoardCesrium(8_000_000)).toBeCloseTo(20);
    expect(hoardCesrium(1_000_000_000)).toBeCloseTo(100);
    const card = legacyCard(s);
    expect(card.rows).toHaveLength(1);
    expect(card.total).toBeCloseTo(20, 0);
  });
});

describe('challenges and other milestones', () => {
  it('Small band stops the den being dug; reaching the goal finishes it', () => {
    const s = hatched(game(), 150);
    s.legacy.challenge = { id: 'small-band', status: 'on' };
    s.crews.den = 5;
    expect(digRate(s, 'den')).toBe(0);
    s.dragon.size = 200;
    const lines = legacyStep(s, T0);
    expect(lines.join(' ')).toMatch(/Small band/);
    expect(s.legacy.challenge.status).toBe('done');
    expect(heirloomTier(s, 'hat', true)).toBe(1);
    settle(s);
    expect(beds(s)).toBe(Math.floor((TUNING.denStart / TUNING.pacesPerBed) * 1.1));
    expect(s.legacy.points).toBe(TUNING.legacy.milestonePoints + TUNING.legacy.challengePoints);
  });

  it('Peaceful hoard blocks raids, and Nobody gets hurt switches off every way to die instead of failing', () => {
    const s = hatched(game(), 100);
    s.legacy.challenge = { id: 'peaceful', status: 'on' };
    expect(raidBlocked(s, targetDef('farmstead')!, T0)).toMatch(/Peaceful/);
    s.legacy.challenge = { id: 'unhurt', status: 'on' };
    expect(raidBlocked(s, targetDef('farmstead')!, T0)).toMatch(/nobody gets hurt/);
    // nobody works a find
    s.idle = 10;
    s.discoveries.push({ id: 99, kind: 'copper-seam', name: 'a seam', left: 100, danger: 0.01, n: 0, deathAcc: 0 } as never);
    expect(assignDiscovery(s, 99, 5)).toBe(0);
    // the lab works carefully
    const lab = roomMult(s, 'lab');
    s.legacy.challenge = null;
    expect(roomMult(s, 'lab')).toBeCloseTo(lab / TUNING.legacy.cowardResearch);
    // a death doesn't fail it (there shouldn't be one): only giving up does
    s.legacy.challenge = { id: 'unhurt', status: 'on' };
    s.losses.died = 1;
    expect(legacyStep(s, T0)).toEqual([]);
    expect(s.legacy.challenge.status).toBe('on');
    expect(failChallenge(s, 'the Chief gave it up.').join()).toMatch(/over/);
    expect(s.legacy.challengeTried).toContain('unhurt');
    expect(raidBlocked(s, targetDef('farmstead')!, T0) ?? '').not.toMatch(/nobody gets hurt/);
  });

  it("Nobody gets hurt can't settle the volcano or the Depths", () => {
    const s = hatched(game(), 100);
    s.legacy.nextSite = 'volcano';
    const n = newRun(s, T0 + 86_400_000, 'unhurt');
    expect(n.legacy.site).toBe('old-cave');
  });

  it('Unscientific keeps research shut', () => {
    const s = hatched(game(), 10);
    s.legacy.challenge = { id: 'unscientific', status: 'on' };
    s.res.meat = 1e6;
    s.res.platinum = 1e4;
    s.rooms.lair!.size = 1000;
    advanceTo(s, T0 + 20 * H);
    expect(s.dragon.size).toBeGreaterThan(TUNING.researchSize);
    expect(s.research.done).not.toContain('scientific-method');
  });

  it('dragon size milestones raise the scale', () => {
    const s = hatched(game(), 352);
    legacyStep(s, T0);
    expect(heirloomTier(s, 'scale')).toBe(0);
    // two milestones in one run: the scale still only rises one tier
    expect(heirloomTier(s, 'scale', true)).toBe(1);
    expect(s.legacy.record).toBe(352);
  });

  it('saves keep the legacy', () => {
    const s = hatched(game(), 300);
    win(s, 'village');
    s.legacy.ranks.war = 2;
    s.legacy.challenge = { id: 'hurry', status: 'failed' };
    const back = deserialize(serialize(s, T0), T0);
    expect(back.legacy.milestones).toEqual(s.legacy.milestones);
    expect(back.legacy.ranks.war).toBe(2);
    expect(back.legacy.challenge).toEqual({ id: 'hurry', status: 'failed' });
    // an old save with no legacy loads as run 1
    const old = deserialize(JSON.stringify({ version: 4, savedAt: T0, state: { ...s, legacy: undefined } }), T0);
    expect(old.legacy.run).toBe(1);
    expect(old.legacy.milestones).toEqual([]);
  });
});

describe("spending this run's points", () => {
  it('counts what the run has earned so far, and balances out when it ends', async () => {
    const { spendablePoints } = await import('../src/game/legacy');
    const s = hatched(game(), 300);
    s.legacy.milestones.push('raid:market-town');
    s.legacy.peakHoard = 27_000_000;
    const card = legacyCard(s).total;
    expect(s.legacy.points).toBe(0);
    expect(spendablePoints(s)).toBeCloseTo(card);
    expect(buyRank(s, 'den')).toBe(true);
    expect(s.legacy.points).toBeLessThan(0);
    const next = newRun(s, T0);
    expect(next.legacy.points).toBeCloseTo(card - 10);
    expect(rank(next, 'den')).toBe(1);
  });
});

describe('run gates', () => {
  it('each new run needs the next place beaten, and from the second on an Adult dragon in the same run', () => {
    const s = hatched(game(), 100);
    s.legacy.beaten.push('village');
    expect(newRunsOpen(s)).toBe(true);
    let next = newRun(s, T0 + 100 * H);
    expect(next.legacy.gate).toBe(1);
    // run 2: the village again isn't enough
    next.dragon.size = 300;
    next.legacy.beaten.push('village');
    expect(newRunsOpen(next)).toBe(false);
    next.legacy.beaten.push('market-town');
    expect(newRunsOpen(next)).toBe(true);
    // but the dragon must be Adult too
    next.dragon.size = TUNING.legacy.runGateSize - 1;
    expect(newRunsOpen(next)).toBe(false);
    expect(runGateText(next)).toMatch(/raise the dragon to 200 paces in this run/);
    next.dragon.size = TUNING.legacy.runGateSize;
    next = newRun(next, T0 + 200 * H);
    expect(next.legacy.gate).toBe(2);
    expect(runGateText(next)).toMatch(/dwarf hold/);
    // past the last gate (the platinum egg), new runs stay open
    next.legacy.gate = TUNING.legacy.runGates.length;
    expect(newRunsOpen(next)).toBe(true);
  });
});

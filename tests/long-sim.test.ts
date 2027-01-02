// Short checks that the long-run sim (sim/) still plays: `npm run sim` does the real work.
import { describe, expect, it } from 'vitest';
import { foundWarren } from '../src/game/economy';
import { newRunInDepths } from '../src/game/legacy';
import { population } from '../src/game/rooms';
import { exportSave, importSave } from '../src/game/save';
import { TUNING } from '../src/game/tuning';
import { forGame } from '../sim/for-game';
import { setTuning } from '../sim/job';
import { firstWarren, makeCtx, playLine } from '../sim/line';
import { pathOf, planById, PLANS } from '../sim/paths';
import { startOf } from '../sim/replay';
import { playWarren } from '../sim/warren';
import { nextVisit, MIDNIGHT, styleOf, T0 } from '../sim/styles';
import { game, H } from './helpers';

describe('the long-run sim', () => {
  it('raises a dragon in its first two days', () => {
    const style = styleOf('steady');
    const [r] = playLine({ runs: 1, style, seed: 1, rule: { fixedDays: 2, maxDays: 2 }, plan: planById('cataclysm') });
    expect(r!.firsts.hatched).toBeLessThan(2);
    expect(r!.size).toBeGreaterThan(60);
    expect(r!.kobolds).toBeGreaterThan(30);
    expect(r!.days).toHaveLength(2);
  }, 20_000);

  it('settles in the Depths and grows its band from the brood room', () => {
    const s = newRunInDepths(firstWarren(1), T0, 1);
    foundWarren(s, { name: 'Snik' }, T0);
    const c = makeCtx(s, { style: styleOf('steady'), path: pathOf(s), now: T0 });
    expect(c.path.id).toBe('depths');
    playWarren(c, { fixedDays: 2, maxDays: 2 });
    expect(population(s)).toBeGreaterThan(40);
    expect(s.dragon.hatched).toBe(true);
  }, 20_000);

  it('picks paths by the plan, and only ones that are open', () => {
    const line = (...x: [string, number][]) => x.map(([path, step]) => ({ path, step, size: 100 }));
    const s = firstWarren(1);
    // with nothing but the first path open, every plan takes it
    for (const p of PLANS) expect(p.next(s, line(['cataclysm', 1])).id).toBe('cataclysm');
    // with the gate finished and a line fit for the Depths
    s.legacy.era = 3;
    s.legacy.gen = 1;
    s.legacy.works.gate = { era: 3, shares: [], doneRun: 1 };
    s.legacy.kogoat.evolution = 6;
    s.legacy.kogoat.foundRun = 1;
    s.legacy.bloodline = { 'fire-hardened': 2, 'webbed-feet': 2, 'lava-blooded': 2 };
    expect(planById('turns').next(s, line(['cataclysm', 3])).id).toBe('depths');
    expect(planById('turns').next(s, line(['cataclysm', 3], ['depths', 2])).id).toBe('cataclysm');
    const stuck = line(['cataclysm', 3], ['depths', 5], ['depths', 4], ['depths', 5], ['depths', 5]);
    expect(planById('stuck').next(s, stuck.slice(0, 4)).id).toBe('depths');
    expect(planById('stuck').next(s, stuck).id).toBe('cataclysm');
    // the Age of Dragons isn't built, so nothing can pick it
    expect(planById('dragons').next(s, line(['cataclysm', 3])).id).toBe('cataclysm');
  });

  it('sleeps at night, whatever the style', () => {
    for (const id of ['keen', 'steady', 'idle']) {
      let now = T0 + 3 * H;
      for (let i = 0; i < 60; i++) {
        now = nextVisit(styleOf(id), T0, now);
        const hour = ((now - MIDNIGHT) / H) % 24;
        expect(hour).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('starts a past warren again from a save, as it began', () => {
    const save = game();
    const entry = { chief: 'Snik', size: 210, days: 5, points: 4 };
    save.legacy.run = 3;
    save.legacy.line = [
      { ...entry, run: 1, milestones: ['raid:village'], form: 'Jewelled gold dragon', pass: {}, era: 0, gen: 0 },
      { ...entry, run: 2, milestones: ['raid:market-town'], site: 'drowned-bog', blood: { 'gold-hungry': 1 }, era: 1, gen: 1, parent: 1 },
    ];
    const s = startOf(save, 2, 5);
    expect(s.legacy.run).toBe(2);
    expect(s.legacy.site).toBe('drowned-bog');
    expect(s.legacy.bloodline).toEqual({ 'gold-hungry': 1 });
    expect(s.legacy.milestones).toEqual(['raid:village']);
    expect(s.legacy.heirTiers.egg).toBe(1);
    expect(s.legacy.bestiary.sort()).toEqual(['gold', 'jewelled']);
    expect(s.dragon.hatched).toBe(false);
    expect(s.chief?.name).toBe('Snik');
    expect(() => startOf(save, 9, 5)).toThrow('no run 9');
  });

  it('turns one of its saves into one the game can load now', () => {
    const s = firstWarren(1);
    s.res.copper = s.lastTick; // an amount as big as a time stays as it is
    const now = T0 + 900 * 24 * H;
    const back = importSave(forGame(exportSave(s, s.lastTick), now), now);
    expect(back.lastTick).toBe(now);
    expect(back.createdAt).toBe(now);
    expect(back.res.copper).toBe(s.res.copper);
  });

  it('changes a tuning number only if there is one', () => {
    const was = TUNING.raids.defenseGrowth;
    setTuning('raids.defenseGrowth', was + 1);
    expect(TUNING.raids.defenseGrowth).toBe(was + 1);
    setTuning('raids.defenseGrowth', was);
    expect(() => setTuning('raids.nonsense', 1)).toThrow('no tuning number');
    expect(() => setTuning('raids.defenseGrowth', 'much')).toThrow('is a number');
  });
});

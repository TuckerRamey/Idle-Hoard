import { describe, expect, it } from 'vitest';
import { hoardNeed } from '../src/game/dragon';
import { appeal, chiefRate, roomMult } from '../src/game/economy';
import { tick } from '../src/game/tick';
import { formFromSeasoning, perkCap } from '../src/game/forms';
import { newRun } from '../src/game/legacy';
import { chiefPerksEarned, perksEarned } from '../src/game/perks';
import { normalize } from '../src/game/save';
import { TUNING } from '../src/game/tuning';
import { game, hatched, T0 } from './helpers';

const DAY = 86_400_000;

function nearElder() {
  const s = hatched(game(), TUNING.elderSize - 0.2);
  s.research.done.push('scientific-method', 'spiced-meat');
  s.rooms.lair!.size = 1e5;
  s.res.meat = 1e7;
  s.res.greens = 1e7;
  s.res.platinum = hoardNeed(TUNING.elderSize + 50) / 1000;
  return s;
}

describe('metal forms at Elder', () => {
  it('takes the metal it ate most hours of since Adult; plain meat counts as copper', () => {
    const s = game();
    expect(formFromSeasoning(s)).toBe('copper');
    s.dragon.seasoned = { none: 30, silver: 20, gold: 25 };
    expect(formFromSeasoning(s)).toBe('copper');
    s.dragon.seasoned.gold = 31;
    expect(formFromSeasoning(s)).toBe('gold');
  });

  it('becomes its form at Elder, once, with a bestiary entry and a gift rank', () => {
    const s = nearElder();
    s.dragon.seasoned = { gold: 100 };
    const r = tick(s, 3600);
    expect(s.dragon.form).toBe('gold');
    expect(s.legacy.bestiary).toEqual(['gold']);
    expect(s.legacy.earned).toEqual(['gold-hungry']);
    expect(r.events.some((e) => e.includes('gold dragon now') && e.includes('bestiary'))).toBe(true);
    s.dragon.seasoned = { silver: 1000 };
    tick(s, 3600);
    expect(s.dragon.form).toBe('gold');
  });

  it("Copper: the Chief's perks are stronger", () => {
    const s = game();
    s.chief!.perks = ['scavenger'];
    const plain = chiefRate(s);
    s.dragon.form = 'copper';
    expect(chiefRate(s) / plain).toBeCloseTo((1 + (TUNING.chiefPerk.scavenger - 1) * 1.5) / TUNING.chiefPerk.scavenger, 5);
  });

  it('Silver: refining faster', () => {
    const s = game();
    const plain = roomMult(s, 'shrine');
    s.dragon.form = 'silver';
    expect(roomMult(s, 'shrine') / plain).toBeCloseTo(TUNING.forms.silverRefine, 5);
  });

  it('Gold: appeal', () => {
    const s = game();
    const plain = appeal(s);
    s.dragon.form = 'gold';
    expect(appeal(s) - plain).toBeCloseTo(TUNING.forms.goldAppeal, 5);
  });

  it('Platinum: the Chief and elders can earn one more', () => {
    const s = game();
    expect(chiefPerksEarned(s, T0 + 100 * DAY)).toBe(TUNING.elderPerks);
    s.dragon.form = 'platinum';
    expect(perkCap(s)).toBe(TUNING.elderPerks + 1);
    expect(chiefPerksEarned(s, T0 + 100 * DAY)).toBe(TUNING.elderPerks + 1);
    const k = {
      id: 1,
      name: 'Vix',
      title: '',
      room: 'fields',
      hours: 0,
      elderSince: T0,
      look: 0,
      traits: [],
      history: [],
      perks: [],
      offer: [],
    };
    expect(perksEarned(k, T0 + 100 * DAY, perkCap(s))).toBe(TUNING.elderPerks + 1);
  });

  it('the bestiary carries to the next run, and the Line remembers the form and gifts', () => {
    const s = nearElder();
    s.dragon.seasoned = { platinum: 10 };
    tick(s, 3600);
    s.dragon.jewelled = true;
    const next = newRun(s, T0 + DAY);
    expect(next.legacy.bestiary).toEqual(['platinum']);
    expect(next.legacy.earned).toEqual([]);
    expect(next.dragon.form).toBe(null);
    const e = next.legacy.line[next.legacy.line.length - 1];
    expect(e!.form).toBe('Jewelled platinum dragon');
    expect(e!.gifts).toEqual(['platinum-throated']);
    const back = normalize(JSON.parse(JSON.stringify(next)), T0);
    expect(back.legacy.line[back.legacy.line.length - 1]!.form).toBe('Jewelled platinum dragon');
  });
});

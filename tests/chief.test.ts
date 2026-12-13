import { afterEach, describe, expect, it, vi } from 'vitest';
import { appeal, arrivalBoost, chiefRate, digRate, foundWarren, generalMult } from '../src/game/economy';
import { advanceTo } from '../src/game/tick';
import { CHIEF_PERKS, chiefPerksEarned, chooseChiefPerk, offerChiefPerk } from '../src/game/perks';
import { targetLoot } from '../src/game/raids';
import { TARGETS } from '../src/game/data';
import { normalize } from '../src/game/save';
import { ratio, resetFloorWarning } from '../src/game/shaman';
import { newGame } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { game, H, T0 } from './helpers';

const DAY = 24 * H;
const rand = () => 0.5;

describe('the Chief earns perks', () => {
  it('a new Chief starts the perk clock and is offered a first habit', () => {
    const s = newGame(T0);
    foundWarren(s, { name: 'Vix' }, T0);
    expect(s.chief).toEqual({ name: 'Vix', since: T0, perks: [], offer: [] });
    const r = advanceTo(s, T0 + 60_000);
    expect(s.chief!.offer).toHaveLength(TUNING.chiefPerkChoices);
    expect(r.events.some((e) => e.includes('first habit'))).toBe(true);
  });

  it('earns one on taking charge, then one every elderPerkDays, up to elderPerks', () => {
    const s = game();
    expect(chiefPerksEarned(s, T0)).toBe(1);
    expect(chiefPerksEarned(s, T0 + TUNING.elderPerkDays * DAY)).toBe(2);
    expect(chiefPerksEarned(s, T0 + 100 * DAY)).toBe(TUNING.elderPerks);
  });

  it('offers only perks not taken, and waits for a pick', () => {
    const s = game();
    for (let i = 0; i < TUNING.elderPerks; i++) {
      const t = T0 + i * TUNING.elderPerkDays * DAY;
      expect(offerChiefPerk(s, t, rand)).not.toBeNull();
      expect(offerChiefPerk(s, t, rand)).toBeNull(); // still waiting
      const offer = s.chief!.offer!;
      expect(new Set(offer).size).toBe(offer.length);
      for (const p of offer) expect(s.chief!.perks).not.toContain(p);
      expect(chooseChiefPerk(s, 'not-a-perk')).toBe(false);
      expect(chooseChiefPerk(s, offer[0]!)).toBe(true);
    }
    expect(s.chief!.perks).toHaveLength(TUNING.elderPerks);
    expect(offerChiefPerk(s, T0 + 100 * DAY, rand)).toBeNull();
  });

  it('every perk has a name and text', () => {
    expect(CHIEF_PERKS.length).toBeGreaterThan(TUNING.elderPerks);
    for (const p of CHIEF_PERKS) expect(p.name && p.text).toBeTruthy();
  });
});

describe("what the Chief's perks do", () => {
  const take = (id: string) => {
    const s = game();
    const before = game();
    s.chief!.perks = [id];
    return { s, before };
  };

  it('Rallying: all work better', () => {
    const { s, before } = take('rallying');
    expect(generalMult(s) / generalMult(before)).toBeCloseTo(1 + TUNING.chiefPerk.rallying);
  });

  it("Scavenger: the Chief's own copper", () => {
    const { s, before } = take('scavenger');
    expect(chiefRate(s) / chiefRate(before)).toBeCloseTo(TUNING.chiefPerk.scavenger);
  });

  it('Hoard-proud: appeal', () => {
    const { s, before } = take('hoard-proud');
    expect(appeal(s) - appeal(before)).toBeCloseTo(TUNING.chiefPerk.hoardProud);
  });

  it('Big talker: arrivals', () => {
    const { s, before } = take('big-talker');
    expect(arrivalBoost(s) / arrivalBoost(before)).toBeCloseTo(1 + TUNING.chiefPerk.bigTalker);
  });

  it('Hard taskmaster: digging', () => {
    const { s, before } = take('hard-taskmaster');
    for (const x of [s, before]) {
      x.idle = 5;
      x.crews.grove = 5;
    }
    const a = digRate(s, 'grove');
    const b = digRate(before, 'grove');
    expect(b).toBeGreaterThan(0);
    expect(a / b).toBeCloseTo(1 + TUNING.chiefPerk.hardTaskmaster);
  });

  it('Haggler: raid loot', () => {
    const { s, before } = take('haggler');
    const target = TARGETS[TARGETS.length - 1];
    const a = targetLoot(s, target!);
    const b = targetLoot(before, target!);
    const k = Object.keys(b).find((x) => (b as any)[x] >= 100)!;
    expect((a as any)[k] / (b as any)[k]).toBeCloseTo(1 + TUNING.chiefPerk.haggler, 1);
  });
});

describe('old saves', () => {
  it('a Chief from before perks starts the clock at the last tick, and unknown perks are dropped', () => {
    const s = normalize({ chief: { name: 'Old' }, lastTick: T0 + H }, T0 + 2 * H);
    expect(s.chief).toEqual({ name: 'Old', since: T0 + H, perks: [], offer: [] });
    const t = normalize(
      { chief: { name: 'Old', since: T0, perks: ['haggler', 'nonsense', 'haggler'], offer: ['haggler', 'rallying'] } },
      T0,
    );
    expect(t.chief).toEqual({ name: 'Old', since: T0, perks: ['haggler'], offer: ['rallying'] });
  });
});

describe('the refine floor', () => {
  const was = TUNING.refineRatio;
  afterEach(() => {
    TUNING.refineRatio = was;
    resetFloorWarning();
    vi.restoreAllMocks();
  });

  it('stays quiet above the floor', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(ratio(game())).toBe(was);
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns once a run when the cuts pass it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    TUNING.refineRatio = 1;
    const s = game();
    expect(ratio(s)).toBe(1.5);
    ratio(s);
    expect(warn).toHaveBeenCalledTimes(1);
    s.legacy.run += 1;
    ratio(s);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

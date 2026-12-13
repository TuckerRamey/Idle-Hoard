// Sites (plan section 2): the vent, the bog and the ruin, their rooms, rules,
// goals and adaptations, and the true forms at Ancient.
import { describe, expect, it } from 'vitest';
import { assign, digRate, eatPerKobold, pensGreens, perWorker, roomMult, shine } from '../src/game/economy';
import { tick } from '../src/game/tick';
import { siteChance } from '../src/game/colonies';
import { danger, mineRate } from '../src/game/expeditions';
import { inheritBloodline, formName } from '../src/game/forms';
import { newRun, siteOpen } from '../src/game/legacy';
import { raidOdds } from '../src/game/raids';
import { roomFor, settle, slotRooms } from '../src/game/rooms';
import { changeBlocked } from '../src/game/room-actions';
import { deserialize, serialize } from '../src/game/save';
import { goalDone } from '../src/game/sites';
import { sitesStep } from '../src/game/sites-step';
import { targetDef } from '../src/game/data';
import type { Discovery, GameState } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { game, hatched, T0 } from './helpers';

const on = (site: string, era = 3) => {
  const s = game();
  s.legacy.era = era;
  s.legacy.gen = 1;
  settle(s, site);
  return s;
};
const seam = (kind = 'copper-seam'): Discovery => ({
  id: 1,
  kind,
  name: 'x',
  left: 100,
  total: 100,
  danger: 0.01,
  n: 0,
  foundAt: T0,
  deathAcc: 0,
});
const always = () => 0;

describe('which sites are open', () => {
  it('the vent from era 1 once a dragon has taken a metal form, the bog from era 2, the ruin from era 3', () => {
    const s = game();
    expect(siteOpen(s, 'old-cave', 0)).toBe(true);
    expect(siteOpen(s, 'fire-vent', 1)).toBe(false);
    s.legacy.bestiary.push('copper');
    expect(siteOpen(s, 'fire-vent', 0)).toBe(false);
    expect(siteOpen(s, 'fire-vent', 1)).toBe(true);
    expect(siteOpen(s, 'drowned-bog', 1)).toBe(false);
    expect(siteOpen(s, 'drowned-bog', 2)).toBe(true);
    expect(siteOpen(s, 'dwarf-ruin', 2)).toBe(false);
    expect(siteOpen(s, 'dwarf-ruin', 3)).toBe(true);
  });

  it('the send-off settles the next egg where it was asked, if that era has it', () => {
    const s = game();
    s.legacy.era = 1;
    s.legacy.gen = 1;
    s.legacy.bestiary.push('copper');
    s.legacy.nextSite = 'fire-vent';
    const next = newRun(s, T0 + 86_400_000);
    expect(next.legacy.site).toBe('fire-vent');
    expect(slotRooms(next).map((r) => r.id)).toEqual(['ash-garden', 'lava-grubs', 'grove', 'quarry', 'expedition']);
    expect(next.rooms['ash-garden']!.size).toBe(TUNING.fieldsStart);
    // the bog isn't open in era 1, so the egg goes to the old cave
    s.legacy.nextSite = 'drowned-bog';
    expect(newRun(s, T0 + 86_400_000).legacy.site).toBe('old-cave');
  });

  it('a site room stands in for its starting room, and that room cannot be swapped in there', () => {
    const s = on('fire-vent');
    s.res.wood = s.res.stone = 10_000;
    expect(roomFor(s, 'fields')).toBe('ash-garden');
    expect(changeBlocked(s, 'fields', 'expedition')).toMatch(/has no moss fields/);
    expect(changeBlocked(s, 'reed-beds', 'expedition')).toMatch(/Only at the drowned bog/);
  });
});

describe('site rules and rooms', () => {
  it('the fire vent: ash gardens, lava grubs, faster digging, worse seams', () => {
    const v = on('fire-vent');
    const c = game();
    expect(perWorker(v, 'ash-garden') / roomMult(v, 'ash-garden')).toBe(18);
    expect(perWorker(v, 'lava-grubs') / roomMult(v, 'lava-grubs')).toBe(16);
    for (const s of [v, c]) {
      s.idle = 10;
      assign(s, 'den', 10);
    }
    expect(digRate(v, 'den')).toBeCloseTo(digRate(c, 'den') * TUNING.sites.ventDig);
    expect(danger(v, seam())).toBeCloseTo(danger(c, seam()) * TUNING.sites.ventSeamDanger);
    expect(danger(v, seam('mushroom-wood'))).toBeCloseTo(danger(c, seam('mushroom-wood')));
  });

  it('the drowned bog: reed beds make wood too, frogs eat no greens, mud pits, more wood, colony sites ×2', () => {
    const b = on('drowned-bog');
    const c = game();
    for (const s of [b, c]) {
      s.idle = 6;
      assign(s, roomFor(s, 'pens'), 3);
      assign(s, roomFor(s, 'fields'), 3);
    }
    expect(pensGreens(b)).toBe(0);
    expect(pensGreens(c)).toBeGreaterThan(0);
    expect(perWorker(b, 'mud-pits') / roomMult(b, 'mud-pits')).toBe(11);
    expect(roomMult(b, 'grove')).toBeCloseTo(roomMult(c, 'grove') * TUNING.sites.bogWood);
    expect(siteChance(b)).toBeCloseTo(Math.min(1, siteChance(c) * TUNING.sites.bogColonySites));
    expect(danger(b, seam('mushroom-wood'))).toBeCloseTo(danger(c, seam('mushroom-wood')) * TUNING.sites.bogExploreDanger);
    b.res.greens = 1e6;
    const wood = b.res.wood;
    tick(b, 3600, T0);
    expect(b.res.wood).toBeGreaterThan(wood + 3 * 6 * 0.9);
  });

  it('the dwarf ruin: iron from the old mine, the haunting spooks kobolds off', () => {
    const r = on('dwarf-ruin');
    r.idle = 3;
    assign(r, 'dwarf-mine', 3);
    r.res.greens = 1e6;
    tick(r, 3600, T0);
    expect(r.res.iron).toBeGreaterThan(5);
    expect(perWorker(r, 'ruin-delving') / roomMult(r, 'ruin-delving')).toBeCloseTo(1.43);
    r.idle = 5;
    const lines = sitesStep(r, 1, always);
    expect(r.idle).toBe(4);
    expect(lines.join()).toMatch(/ruin/);
  });
});

describe('goals and adaptations', () => {
  it("finishing the vent's goal earns Fire-hardened, and the line can keep a rank", () => {
    const s = hatched(on('fire-vent', 1), TUNING.sites.ventGoalSize);
    expect(goalDone(s)).toBe(false);
    sitesStep(s, 0, Math.random);
    expect(goalDone(s)).toBe(true);
    expect(s.legacy.earned).toContain('fire-hardened');
    s.legacy.keepAdapt = 'fire-hardened';
    expect(inheritBloodline(s)['fire-hardened']).toBe(1);
  });

  it('adaptations do what they say', () => {
    const s = game();
    const c = game();
    s.legacy.bloodline = { 'fire-hardened': 2, 'webbed-feet': 3, 'rune-marked': 1 };
    const A = TUNING.adaptations;
    expect(mineRate(s, seam())).toBeCloseTo(mineRate(c, seam()) * (1 + A['fire-hardened'][1]!));
    expect(danger(s, seam())).toBeCloseTo(danger(c, seam()) * (1 - A.fireDanger[1]!));
    expect(eatPerKobold(s)).toBeCloseTo(eatPerKobold(c) * (1 - A['webbed-feet'][2]!));
    expect(roomMult(s, 'lab')).toBeCloseTo(roomMult(c, 'lab') * (1 + A['rune-marked'][0]!));
  });

  it('gifts and adaptations have their own slots', () => {
    const s = hatched(on('fire-vent', 1), 300);
    s.legacy.bloodline = { 'webbed-feet': 1, 'rune-marked': 1, 'magpie-eyed': 1, 'gold-hungry': 1, 'sharp-eyed': 1 };
    sitesStep(s, 0, Math.random);
    s.legacy.keepAdapt = 'fire-hardened';
    expect(inheritBloodline(s)['fire-hardened']).toBe(1);
    // three gifts fill the gift slots, but the adaptation slots still had room
    expect(Object.keys(inheritBloodline(s))).toHaveLength(6);
  });
});

describe('true forms at Ancient', () => {
  const ancient = (site: string, form: 'copper' | 'silver' | 'gold', era = 2): GameState => {
    const s = hatched(on(site, era), TUNING.ancientSize);
    s.dragon.form = form;
    return s;
  };

  it('a gold dragon reaching Ancient on the vent in era 2 becomes a Sun dragon', () => {
    const s = ancient('fire-vent', 'gold');
    const before = shine(s);
    const lines = sitesStep(s, 0, Math.random);
    expect(s.dragon.trueForm).toBe('sun');
    expect(formName(s, false)).toBe('Sun dragon');
    expect(shine(s)).toBeCloseTo(before * TUNING.trueForms.sunShine);
    expect(s.legacy.bestiary).toContain('sun');
    expect(s.legacy.earned).toEqual(expect.arrayContaining(['gold-hungry', 'fire-hardened']));
    expect(lines.join(' ')).toMatch(/sun dragon/);
  });

  it('not before era 2, and not off its site', () => {
    const early = ancient('fire-vent', 'gold', 1);
    sitesStep(early, 0, Math.random);
    expect(early.dragon.trueForm).toBeNull();
    const cave = ancient('old-cave', 'gold');
    sitesStep(cave, 0, Math.random);
    expect(cave.dragon.trueForm).toBeNull();
  });

  it('jewelled comes first on the bog; the ruin has the Rune king and the Hoard dragon', () => {
    const j = ancient('drowned-bog', 'copper');
    j.dragon.jewelled = true;
    sitesStep(j, 0, Math.random);
    expect(j.dragon.trueForm).toBe('jade');
    const m = ancient('drowned-bog', 'copper');
    sitesStep(m, 0, Math.random);
    expect(m.dragon.trueForm).toBe('moss');
    const r = ancient('dwarf-ruin', 'silver');
    sitesStep(r, 0, Math.random);
    expect(r.dragon.trueForm).toBe('rune-king');
  });

  it('Tough hides (from the Forge dragon) cuts raid losses', () => {
    const s = hatched(game(), 100);
    const c = hatched(game(), 100);
    s.legacy.bloodline = { 'tough-hides': 1 };
    const t = targetDef('village')!;
    expect(raidOdds(s, t, 10).lossShare).toBeLessThan(raidOdds(c, t, 10).lossShare);
  });
});

describe('saves', () => {
  it('keep the site, the true form and the adaptations; old saves are in the old cave', () => {
    const s = ancient2();
    const back = deserialize(serialize(s, T0), T0);
    expect(back.legacy.site).toBe('drowned-bog');
    expect(back.dragon.trueForm).toBe('moss');
    expect(back.legacy.bloodline['webbed-feet']).toBe(2);
    expect(back.legacy.keepAdapt).toBe('webbed-feet');
    expect(slotRooms(back).map((r) => r.id)).toContain('reed-beds');
    const old = JSON.parse(serialize(game(), T0));
    delete old.state.legacy.site;
    delete old.state.dragon.trueForm;
    const o = deserialize(JSON.stringify(old), T0);
    expect(o.legacy.site).toBe('old-cave');
    expect(o.dragon.trueForm).toBeNull();
  });
});

function ancient2(): GameState {
  const s = on('drowned-bog', 2);
  s.dragon.trueForm = 'moss';
  s.legacy.bloodline = { 'webbed-feet': 2 };
  s.legacy.earned = ['webbed-feet'];
  s.legacy.keepAdapt = 'webbed-feet';
  return s;
}

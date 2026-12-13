// The cutaway scene and the kobold noises. Both are cosmetic, so these check
// what's drawn where and that the noise rules hold, not any balance.
import { describe, expect, it } from 'vitest';
import { assign } from '../src/game/economy';
import { Chatter, CHATTER, rippleRadius, bubbleOps } from '../src/render/chatter';
import { bandHeight, bandRooms, floorWidth, layout, MAX_FLOOR, MIN_FLOOR, sceneHeight } from '../src/render/layout';
import { CHIEF_HAT, DIG_WALL_X, NAMED_HATS, NOISES, SCENE_W, SPRITES } from '../src/render/manifest';
import { animLength, bubblePoint, buildScene, frameAt, hatOp, hoardLook, walkAt, walkMs, type Speaker } from '../src/render/scene';
import { game, hatched, T0 } from './helpers';

describe('cutaway', () => {
  it('stacks every room under the lair, with a taller band for the mushroom tree', () => {
    const s = game();
    const bands = layout(s);
    expect(bands[0]!.room).toBe('lair');
    expect(bands.map((b) => b.room).slice(1)).toEqual(bandRooms(s));
    expect(bandRooms(s)).toEqual(['den', 'fields', 'pens', 'grove', 'quarry', 'expedition', 'lab', 'shrine']);
    const last = bands[bands.length - 1];
    expect(last!.top + last!.height).toBe(sceneHeight(bands));
    for (let i = 1; i < bands.length; i++) expect(bands[i]!.top).toBe(bands[i - 1]!.top + bands[i - 1]!.height);
    const grove = bands.find((b) => b.room === 'grove')!;
    const tree = SPRITES.mushroom_tree_standing;
    expect(grove.floorY - grove.top).toBeGreaterThanOrEqual((tree!.feet ?? 0) + 1 - 10); // all but the transparent top rows fit
    expect(bandHeight('den')).toBe(88);
  });

  it('rooms are drawn wider as they grow, up to the edge', () => {
    expect(floorWidth(30)).toBeGreaterThan(MIN_FLOOR);
    expect(floorWidth(120)).toBeGreaterThan(floorWidth(30));
    expect(floorWidth(1e6)).toBe(MAX_FLOOR);
    const s = game();
    s.rooms.den!.size = 1e6;
    expect(layout(s).find((b) => b.room === 'den')!.wallX).toBeLessThanOrEqual(SCENE_W);
  });

  it('spare kobolds dig at the dig face, and sit it out when there is nothing to dig with', () => {
    const s = game();
    s.idle = 5;
    assign(s, 'quarry', 5); // fits 3, so 2 dig
    s.res.wood = s.res.stone = 1e6;
    const quarry = layout(s).find((b) => b.room === 'quarry')!;
    const digs = buildScene(s, T0).ops.filter((o) => o.sprite === 'kobold_dig_claws');
    expect(digs.length).toBeGreaterThanOrEqual(1);
    for (const d of digs) expect(d.y + 60).toBe(quarry.floorY); // feet on the floor
    expect(Math.max(...digs.map((d) => d.x)) + DIG_WALL_X).toBe(quarry.wallX); // claws at the wall
    s.res.wood = s.res.stone = 0;
    const ops = buildScene(s, T0).ops;
    expect(ops.some((o) => o.sprite === 'kobold_dig_claws')).toBe(false);
    expect(ops.filter((o) => o.sprite === 'kobold_sit_wait')).toHaveLength(2);
  });

  it('diggers prop up the ceiling and carry rubble now and then', () => {
    const s = game();
    s.idle = 5;
    assign(s, 'quarry', 5);
    s.res.wood = s.res.stone = 1e6;
    const seen = new Set<string>();
    for (let t = 0; t < 70_000; t += 125) for (const o of buildScene(s, T0 + t).ops) seen.add(o.sprite);
    expect(seen.has('kobold_prop_ceiling')).toBe(true);
    expect(seen.has('timber_post')).toBe(true);
    expect(seen.has('kobold_walk_carry_basket')).toBe(true);
    expect(seen.has('load_rubble_basket')).toBe(true);
    expect(seen.has('kobold_walk_carry_basket_arm')).toBe(true);
  });

  it('every room shows its own job', () => {
    const s = game();
    s.research.done.push('kobold-shaman', 'silver', 'scientific-method');
    s.idle = 40;
    s.res.copper = 1e6;
    for (const r of ['fields', 'pens', 'grove', 'quarry', 'expedition', 'lab', 'shrine']) assign(s, r, 3);
    const seen = new Set<string>();
    for (let t = 0; t < 45_000; t += 250) for (const o of buildScene(s, T0 + t).ops) seen.add(o.sprite);
    for (const sprite of [
      'kobold_moss_pluck',
      'moss_patch',
      'kobold_pens_toss_greens',
      'pen_fence',
      'grub_wiggle',
      'kobold_grub_pat',
      'kobold_mushroom_chop',
      'mushroom_tree_standing',
      'mushroom_tree_felled',
      'kobold_walk_carry_front',
      'load_sack',
      'kobold_deephole_pick',
      'quarry_hole',
      'kobold_expedition_return',
      'kobold_expedition_pack',
      'kobold_lab_pour',
      'lab_bench',
      'shaman_chant_with_staff',
      'shaman_scream_with_staff',
      'shrine_circle',
      'shrine_glow_copper',
      'bed_den',
      'kobold_den_sleep',
      'kobold_den_eat',
      'kobold_stand',
    ])
      expect(seen, sprite).toContain(sprite);
  });

  it('a lab pour now and then goes up in smoke', () => {
    const s = game();
    s.research.done.push('scientific-method');
    s.idle = 3;
    assign(s, 'lab', 1);
    let booms = 0;
    for (let t = 0; t < 30 * 60_000; t += 500) if (buildScene(s, T0 + t).ops.some((o) => o.sprite === 'kobold_lab_explosion')) booms++;
    expect(booms).toBeGreaterThan(0);
  });

  it('a shaman mid-scream can never make or echo a noise', () => {
    const s = game();
    s.research.done.push('kobold-shaman', 'silver');
    s.idle = 3;
    assign(s, 'shrine', 3);
    s.res.copper = 0;
    let screams = 0;
    for (let t = 0; t < 12_000; t += 125)
      screams += buildScene(s, T0 + t).ops.filter((o) => o.sprite === 'shaman_scream_with_staff').length;
    expect(screams).toBe(0);
    s.res.copper = 1e6;
    for (let t = 0; t < 12_000; t += 125) {
      const sc = buildScene(s, T0 + t);
      const screaming = sc.ops.filter((o) => o.sprite === 'shaman_scream_with_staff').length;
      screams += screaming;
      const shamans = sc.speakers.filter((k) => k.id.startsWith('shrine:')).length;
      expect(shamans).toBe(3 - screaming);
    }
    expect(screams).toBeGreaterThan(0);
  });

  it('the Chief wears the top hat, picks up copper before the egg hatches, and pats the dragon after', () => {
    const s = game();
    const seen = (sprite: string) => {
      for (let t = 0; t < 30_000; t += 125) if (buildScene(s, T0 + t).ops.some((o) => o.sprite === sprite)) return true;
      return false;
    };
    expect(seen('chief_pickup_copper')).toBe(true);
    expect(seen('chief_pat_dragon')).toBe(false);
    expect(seen(CHIEF_HAT.sprite)).toBe(true);
    hatched(s, 100);
    expect(seen('chief_pat_dragon')).toBe(true);
    expect(seen('chief_point_orders')).toBe(true);
    expect(seen('chief_pickup_copper')).toBe(false);
  });

  it('walkers move a whole step per frame, so their feet never slide', () => {
    const move = SPRITES.kobold_walk!.animations.main!.move!;
    expect(move).toBeCloseTo(2.333);
    expect(walkAt('kobold_walk', 0, 100).dx).toBe(0);
    expect(walkAt('kobold_walk', 89, 100).dx).toBe(0);
    expect(walkAt('kobold_walk', 90, 100).dx).toBeCloseTo(move);
    expect(walkAt('kobold_walk', 1e6, 100).dx).toBe(100);
    expect(walkMs('kobold_walk', 100)).toBe(Math.ceil(100 / move) * 90);
  });

  it('hats sit on the head point with their offset, and mirror with the kobold', () => {
    const op = { sprite: 'kobold_stand', anim: 'main', frame: 0, x: 100, y: 50 };
    const [hx, hy] = SPRITES.kobold_stand!.animations.main!.heads![0]!;
    const h = hatOp(CHIEF_HAT, op)!;
    expect([h.x, h.y]).toEqual([100 + hx + CHIEF_HAT.offset[0], 50 + hy + CHIEF_HAT.offset[1]]);
    const f = hatOp(CHIEF_HAT, { ...op, flip: true })!;
    expect(f.x).toBe(100 + (63 - hx) - CHIEF_HAT.offset[0] - CHIEF_HAT.w + 1);
    expect(f.flip).toBe(true);
    // the bubble goes above the head, and above a hat
    expect(bubblePoint(op)).toEqual({ x: 100 + hx + 2, y: 50 + hy - 5 });
    expect(bubblePoint(op, CHIEF_HAT)!.y).toBeLessThan(h.y);
    expect(NAMED_HATS).toHaveLength(6);
  });

  it('the hoard shows what it holds, and stops growing at s5', () => {
    const s = game();
    s.res.copper = 1000;
    s.res.silver = s.res.gold = s.res.platinum = 0;
    s.gems = {};
    let h = hoardLook(s);
    expect(h.base).toBe('copper');
    expect(h.levels).toMatchObject({ copper: 5, silver: 0, gold: 0, platinum: 0, gems: 0 });
    expect(h.sparkle).toBe(1);
    s.res.gold = 100;
    h = hoardLook(s);
    expect(h.levels.gold).toBe(1);
    expect(h.sparkle).toBe(2);
    s.res.gold = 1000;
    expect(hoardLook(s).sparkle).toBe(3);
    s.res.copper = 1e12;
    expect(hoardLook(s).size).toBe('s5');
    const ops = buildScene(s, T0).ops.filter((o) => o.group === 'hoard');
    expect(ops[0]!.sprite).toBe('hoard_s5_base_copper');
  });

  it("uses each strip's own frame timings, and holds the first frame on low motion", () => {
    const dig = SPRITES.kobold_dig_claws!.animations.main;
    expect(dig!.durations).toEqual([110, 110, 110, 110]);
    expect(animLength('kobold_dig_claws')).toBe(440);
    expect(frameAt('kobold_dig_claws', 'main', 0)).toBe(0);
    expect(frameAt('kobold_dig_claws', 'main', 115)).toBe(1);
    expect(frameAt('kobold_dig_claws', 'main', 440 + 225)).toBe(2);
    expect(frameAt('kobold_dig_claws', 'main', 225, true)).toBe(0);
    // one-shots hold their last frame
    expect(frameAt('kobold_expedition_pack', 'main', 1e6)).toBe(5);
  });

  it('every sprite points at a real picture', () => {
    for (const [id, d] of Object.entries(SPRITES)) expect(d.src.startsWith('missing:'), `${id}: ${d.src}`).toBe(false);
  });

  it('every sprite the scene asks for exists', () => {
    const s = game();
    s.research.done.push('kobold-shaman', 'silver', 'scientific-method');
    s.idle = 40;
    s.res.copper = 1e6;
    for (const r of ['fields', 'pens', 'grove', 'quarry', 'expedition', 'lab', 'shrine', 'den']) assign(s, r, 4);
    for (let t = 0; t < 30_000; t += 500) for (const o of buildScene(s, T0 + t).ops) expect(SPRITES[o.sprite], o.sprite).toBeDefined();
  });

  it('the same moment draws the same scene', () => {
    const s = game();
    s.idle = 4;
    expect(JSON.stringify(buildScene(s, T0 + 5000))).toBe(JSON.stringify(buildScene(s, T0 + 5000)));
  });
});

/** A row of kobolds `gap` pixels apart. */
function row(n: number, gap: number, y = 100): Speaker[] {
  return Array.from({ length: n }, (_, i) => ({ id: `k${i}`, x: i * gap, y, right: true }));
}

/** A repeatable stand-in for Math.random. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('kobold noises', () => {
  it('the reach grows with each echo, up to the cap', () => {
    expect(rippleRadius(0)).toBe(CHATTER.radiusBase);
    expect(rippleRadius(3)).toBe(CHATTER.radiusBase + 3 * CHATTER.radiusPerEcho);
    expect(rippleRadius(1000)).toBe(CHATTER.radiusMax);
  });

  it('nobody says it twice inside the cooldown, so a ripple always ends', () => {
    // echo always: everyone in a tight crowd gets it, once each
    const c = new Chatter(() => 0);
    const crowd = row(20, 10);
    let t = 0;
    const said = new Map<string, number>();
    for (; t < 39_000; t += 125)
      for (const b of c.update(t, crowd)) if (b.age === 0) said.set(b.speaker.id, (said.get(b.speaker.id) ?? 0) + 1);
    expect([...said.values()].every((n) => n === 1)).toBe(true);
    expect(c.spoken).toBe(crowd.length);
  });

  it('a kobold out of reach never hears it', () => {
    const c = new Chatter(() => 0);
    const far = [...row(2, 10), { id: 'far', x: 5000, y: 100, right: true }];
    for (let t = 0; t < 39_000; t += 125) c.update(t, far);
    expect(c.spoken).toBe(2);
  });

  it('starts a noise somewhere every 20 to 40 seconds', () => {
    const c = new Chatter(seeded(7));
    const crowd = row(4, 1000); // too far apart to echo
    const hour = 3_600_000;
    for (let t = 0; t < hour; t += 250) c.update(t, crowd);
    // one every 30 s on average, less any that land while all four are on cooldown
    expect(c.spoken).toBeGreaterThan(90);
    expect(c.spoken).toBeLessThan(181);
  });

  it('bubbles point at the head, tail on the side the kobold faces from', () => {
    const ops = bubbleOps([{ speaker: { id: 'a', x: 100, y: 50, right: true }, noise: 'yip', age: 500 }], false, SCENE_W);
    expect(ops[0]!.sprite).toBe('bubble-yip-l');
    const [ax, ay] = SPRITES['bubble-yip-l']!.anchor!;
    expect([ops[0]!.x + ax, ops[0]!.y + ay]).toEqual([100, 50]);
    expect(ops[0]!.frame).toBe(2); // holding
    const still = bubbleOps([{ speaker: { id: 'a', x: 100, y: 50, right: false }, noise: 'weh', age: 0 }], true, SCENE_W);
    expect(still[0]!.sprite).toBe('bubble-weh-r-still');
  });

  it('every noise, mlem included, has a bubble with its tail either side, popping and still', () => {
    expect(NOISES).toContain('mlem');
    for (const n of NOISES)
      for (const side of ['l', 'r'])
        for (const v of ['', '-still']) expect(SPRITES[`bubble-${n}-${side}${v}`], `${n} ${side}${v}`).toBeDefined();
  });
});

// The cutaway scene and the kobold noises. Both are cosmetic, so these check
// what's drawn where and that the noise rules hold, not any balance.
import { describe, expect, it } from 'vitest';
import { assign } from '../src/game/economy';
import { Chatter, CHATTER, rippleRadius, bubbleOps } from '../src/render/chatter';
import { BAND_ROOMS, floorWidth, layout, MAX_FLOOR, MIN_FLOOR, SCENE_H } from '../src/render/layout';
import { SCENE_W, SPRITES } from '../src/render/manifest';
import { animLength, buildScene, frameAt, type Speaker } from '../src/render/scene';
import { game, hatched, T0 } from './helpers';

describe('cutaway', () => {
  it('stacks every room under the lair', () => {
    const bands = layout(game());
    expect(bands[0].room).toBe('lair');
    expect(bands.map((b) => b.room).slice(1)).toEqual(BAND_ROOMS);
    const last = bands[bands.length - 1];
    expect(last.top + last.height).toBe(SCENE_H);
    for (let i = 1; i < bands.length; i++) expect(bands[i].top).toBe(bands[i - 1].top + bands[i - 1].height);
  });

  it('rooms are drawn wider as they grow, up to the edge', () => {
    expect(floorWidth(30)).toBeGreaterThan(MIN_FLOOR);
    expect(floorWidth(120)).toBeGreaterThan(floorWidth(30));
    expect(floorWidth(1e6)).toBe(MAX_FLOOR);
    const s = game();
    s.rooms.den.size = 1e6;
    const den = layout(s).find((b) => b.room === 'den')!;
    expect(den.wallX).toBeLessThanOrEqual(SCENE_W);
    expect(den.rubble).toBeGreaterThan(0);
  });

  it('spare kobolds dig at the dig face with the new strip, and sit it out when there is nothing to dig with', () => {
    const s = game();
    s.idle = 5;
    assign(s, 'quarry', 5); // fits 3, so 2 dig
    s.res.wood = s.res.stone = 1e6;
    const quarry = layout(s).find((b) => b.room === 'quarry')!;
    const digs = buildScene(s, T0).ops.filter((o) => o.sprite === 'kobold-dig');
    expect(digs).toHaveLength(2);
    for (const d of digs) expect(d.y + 60).toBe(quarry.floorY); // feet on the floor
    expect(Math.max(...digs.map((d) => d.x)) + 54).toBe(quarry.wallX); // claws at the wall
    s.res.wood = s.res.stone = 0;
    const ops = buildScene(s, T0).ops;
    expect(ops.some((o) => o.sprite === 'kobold-dig')).toBe(false);
  });

  it('shamans scream only while there is metal to refine', () => {
    const s = game();
    s.research.done.push('kobold-shaman', 'silver');
    s.idle = 3;
    assign(s, 'shrine', 3);
    const screams = (state: typeof s) => {
      let n = 0;
      for (let t = 0; t < 12_000; t += 125) n += buildScene(state, T0 + t).ops.filter((o) => o.sprite === 'kobold-scream').length;
      return n;
    };
    s.res.copper = 0;
    expect(screams(s)).toBe(0);
    s.res.copper = 1e6;
    expect(screams(s)).toBeGreaterThan(0);
  });

  it('the Chief picks up copper before the egg hatches, and pats the dragon after', () => {
    const s = game();
    const seen = (sprite: string) => {
      for (let t = 0; t < 30_000; t += 125) if (buildScene(s, T0 + t).ops.some((o) => o.sprite === sprite)) return true;
      return false;
    };
    expect(seen('kobold-pickup')).toBe(true);
    expect(seen('kobold-pat')).toBe(false);
    hatched(s, 100);
    expect(seen('kobold-pat')).toBe(true);
    expect(seen('kobold-pickup')).toBe(false);
  });

  it('uses each strip\'s own frame timings, and holds the first frame on low motion', () => {
    const dig = SPRITES['kobold-dig'].animations.main;
    expect(dig.durations).toEqual([110, 110, 110, 110]);
    expect(animLength('kobold-dig', 'main')).toBe(440);
    expect(frameAt('kobold-dig', 'main', 0)).toBe(0);
    expect(frameAt('kobold-dig', 'main', 115)).toBe(1);
    expect(frameAt('kobold-dig', 'main', 440 + 225)).toBe(2);
    expect(frameAt('kobold-dig', 'main', 225, true)).toBe(0);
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
    for (; t < 39_000; t += 125) for (const b of c.update(t, crowd)) if (b.age === 0) said.set(b.speaker.id, (said.get(b.speaker.id) ?? 0) + 1);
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
    expect(ops[0].sprite).toBe('bubble-yip-l');
    const [ax, ay] = SPRITES['bubble-yip-l'].anchor!;
    expect([ops[0].x + ax, ops[0].y + ay]).toEqual([100, 50]);
    expect(ops[0].frame).toBe(2); // holding
    const still = bubbleOps([{ speaker: { id: 'a', x: 100, y: 50, right: false }, noise: 'weh', age: 0 }], true, SCENE_W);
    expect(still[0].sprite).toBe('bubble-weh-r-still');
  });
});

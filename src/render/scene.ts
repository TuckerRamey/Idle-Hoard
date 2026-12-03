// Works out what to draw at a given moment. Pure: no DOM, no canvas.
// The renderer compares the result with the previous one and only redraws
// the canvas when something actually changed.
//
// The scene is a cutaway: the dragon's lair on top, every other room stacked
// beneath it (see layout.ts). Each room shows its kobolds at their job, and
// its spare kobolds digging at the dig face on its right.

import { HOARD_SIZE_THRESHOLDS, roomDef } from '../game/data';
import { look } from '../game/dragon';
import { digBlocked, hoardValue, spare, working } from '../game/economy';
import { kogoatActive, kogoatBuried, pileGems, pilePaces } from '../game/kogoat';
import { namedIn } from '../game/named';
import { ratio, tiers } from '../game/shaman';
import type { GameState, MotionSetting, NamedKobold } from '../game/state';
import { type Band, layout } from './layout';
import { ART, type ArtRef, DIG_WALL_X, drawnSize, PAT_CONTACT, SPRITES } from './manifest';

export interface DrawOp {
  sprite: string;
  anim: string;
  frame: number;
  x: number;
  y: number;
  flip?: boolean;
}

/** A kobold that can make a noise: where its head is, and which way it faces. */
export interface Speaker {
  id: string;
  x: number;
  y: number;
  right: boolean;
}

export interface Scene {
  bands: Band[];
  ops: DrawOp[];
  speakers: Speaker[];
}

/** Silver or gold shows on the pile once it's this share of the hoard's worth. */
const METAL_SHARE = 0.05;
/** Most kobolds shown at a room's job, and digging at its dig face, to keep it readable and cheap. */
export const MAX_VISIBLE_PER_WORKER = 6;
export const MAX_VISIBLE_DIGGERS = 3;
/** Diggers stand this far apart at the dig face. */
const DIGGER_GAP = 30;
/** Room left clear in front of the dig face for the diggers, when there are any. */
function digZone(n: number): number {
  return n > 0 ? 54 + DIGGER_GAP * (Math.min(n, MAX_VISIBLE_DIGGERS) - 1) + 8 : 8;
}
/** Stand-in art walks at its old speeds, times its upscale. */
const OLD_SPEED_SCALE = 4;
/** The Chief hauls a little slower than a scavenger: they keep stopping to admire the egg. */
const CHIEF_SPEED = 14 * OLD_SPEED_SCALE;
/** How long a hauler spends at their job before carrying the load back. */
const HAUL_WORK_MS = 3000;
/** Each shaman screams about this often while there's metal to refine. */
const SCREAM_EVERY_MS = 12000;
/** The dragon snores for 20 seconds, then counts coins for 8. */
const DRAGON_CYCLE_MS = 28000;
const DRAGON_SNORE_MS = 20000;
/** After hatching, the Chief gives orders, then now and then goes and pats the dragon while it snores. */
const PAT_AT_MS = 6000;
const PAT_WALK_MS = 1000;
const PAT_TIMES = 2;
const HOARD_X = 190; // centre of the hoard
const PILE_X = 64; // centre of the Kogoat's pile, by the lair door

export function hoardSize(worth: number): number {
  let s = 0;
  HOARD_SIZE_THRESHOLDS.forEach((t, i) => {
    if (worth >= t) s = i;
  });
  return s;
}

/** How often the scene can change, in ms. Low motion steps once a second. */
export function stepMs(motion: MotionSetting): number {
  return motion === 'low' ? 1000 : 125;
}

/** How long one pass of an animation takes, in ms (0 for a still). */
export function animLength(sprite: string, anim: string): number {
  const a = SPRITES[sprite]?.animations[anim];
  if (!a) return 0;
  if (a.durations) return a.durations.reduce((s, d) => s + d, 0);
  return a.fps > 0 ? (a.frames / a.fps) * 1000 : 0;
}

/**
 * The frame showing `t` ms into an animation. Strips with per-frame timings hold their first
 * frame on low motion, rather than jumping about once a second.
 */
export function frameAt(sprite: string, anim: string, t: number, low = false): number {
  const a = SPRITES[sprite]?.animations[anim];
  if (!a || a.frames <= 1) return 0;
  if (a.durations) {
    if (low) return 0;
    const total = animLength(sprite, anim);
    let p = a.loop === false ? Math.min(Math.max(0, t), total - 1) : ((t % total) + total) % total;
    for (let i = 0; i < a.durations.length; i++) {
      if (p < a.durations[i]) return i;
      p -= a.durations[i];
    }
    return a.frames - 1;
  }
  if (a.fps <= 0) return 0;
  return Math.floor((Math.max(0, t) / 1000) * a.fps) % a.frames;
}

/** A sprite's head point in scene pixels, for a draw op (mirrored when flipped). */
export function headOf(op: DrawOp): { x: number; y: number } {
  const d = SPRITES[op.sprite];
  const k = d?.scale ?? 1;
  const [hx, hy] = d?.animations[op.anim]?.head ?? d?.head ?? [0, 0];
  const fx = op.flip ? (d?.frameW ?? 0) - 1 - hx : hx;
  return { x: op.x + fx * k, y: op.y + hy * k };
}

/** The op that stands a sprite's feet on `floorY`, with its frame box starting at `x`. */
function stand(ref: ArtRef, x: number, floorY: number, frame: number, flip = false): DrawOp {
  const d = SPRITES[ref.sprite];
  const k = d?.scale ?? 1;
  const feet = d?.feet ?? (d?.frameH ?? 0) - 1;
  return { sprite: ref.sprite, anim: ref.anim, frame, x: Math.round(x), y: Math.round(floorY - (feet + 1) * k), flip: flip || undefined };
}

/** A named kobold's hat, with its head point on the kobold's; it bobs with the head on stand-in walking frames. */
function hat(lookId: number, o: DrawOp): DrawOp {
  const h = SPRITES.hats;
  const k = h.scale ?? 1;
  const head = headOf(o);
  const [hx, hy] = h.head ?? [0, 0];
  const fx = o.flip ? h.frameW - 1 - hx : hx;
  const old = (SPRITES[o.sprite]?.scale ?? 1) > 1;
  const bob = old && (o.anim === 'walk' || o.anim === 'carry') && o.frame % 2 === 1 ? k : 0;
  return { sprite: 'hats', anim: 'looks', frame: lookId, x: head.x - fx * k, y: head.y - hy * k + bob, flip: o.flip };
}

/** Pile half-width and height for a hoard size, matching the placeholder art (drawn 2x). */
function pileShape(size: number) {
  return { rx: (10 + size * 9) * 2, ry: (3 + size * 6) * 2 };
}

/** The goat pile's frame for its size in paces. */
function pileFrame(paces: number): number {
  return paces < 0.5 ? 0 : paces < 3 ? 1 : paces < 15 ? 2 : 3;
}

/** How tall the goat pile is drawn, so the goat stands on top of it. */
function pileHeight(paces: number): number {
  return paces > 0 ? Math.round((2 + pileFrame(paces) * 2.5) * 2) : 0;
}

/** Whether the shamans have metal to work. */
function refining(state: GameState): boolean {
  const r = ratio(state);
  return tiers(state).some(([from]) => (state.res[from] ?? 0) >= r);
}

class SceneBuilder {
  ops: DrawOp[] = [];
  speakers: Speaker[] = [];
  constructor(
    readonly state: GameState,
    readonly t: number,
    readonly low: boolean,
  ) {}

  /** Add a kobold: its sprite, its hat if it's named, and it as someone who can make a noise. */
  kobold(id: string, op: DrawOp, star?: NamedKobold) {
    this.ops.push(op);
    if (star) this.ops.push(hat(star.look, op));
    const h = headOf(op);
    this.speakers.push({ id, x: h.x, y: h.y, right: !op.flip });
  }

  frame(ref: ArtRef, t: number) {
    return frameAt(ref.sprite, ref.anim, t, this.low);
  }

  /** The spare kobolds digging at a room's dig face, or sitting it out when digging is blocked. */
  diggers(band: Band, stars: NamedKobold[] = []) {
    const n = Math.min(spare(this.state, band.room), MAX_VISIBLE_DIGGERS);
    const blocked = digBlocked(this.state, band.room);
    for (let i = 0; i < n; i++) {
      const ref = blocked ? ART.wait : ART.dig;
      const x = blocked ? band.wallX - drawnSize(ref.sprite).w - 4 - i * DIGGER_GAP : band.wallX - DIG_WALL_X - i * DIGGER_GAP;
      const op = stand(ref, x, band.floorY, blocked ? 0 : this.frame(ref, this.t + i * 170));
      this.kobold(`${band.room}:d${i}`, op, stars[i]);
    }
  }

  /** Where a room's workers stand, spread across the floor short of the dig face. */
  slots(band: Band, n: number, frameW: number): number[] {
    const from = band.doorX + 10;
    const to = Math.max(from, band.wallX - digZone(spare(this.state, band.room)) - frameW);
    const gap = n > 1 ? Math.max(12, Math.min(40, (to - from) / (n - 1))) : 0;
    return Array.from({ length: n }, (_, i) => from + i * gap);
  }

  station(band: Band) {
    const def = roomDef(band.room)!;
    const n = Math.min(working(this.state, band.room), MAX_VISIBLE_PER_WORKER);
    const stars = namedIn(this.state, band.room);
    const ref: ArtRef = { sprite: def.sprite, anim: 'work' };
    const shrine = band.room === 'shrine';
    const busy = shrine && refining(this.state);
    const xs = this.slots(band, n, drawnSize(def.sprite).w);
    for (let i = 0; i < n; i++) {
      let op: DrawOp;
      if (shrine) {
        // shamans scream in short staggered bursts while there's metal to refine, and chant between
        const phase = (this.t + i * 1700 + (i * SCREAM_EVERY_MS) / Math.max(1, n)) % SCREAM_EVERY_MS;
        const scream = animLength(ART.scream.sprite, ART.scream.anim);
        if (busy && phase < scream) op = stand(ART.scream, xs[i], band.floorY, this.frame(ART.scream, phase));
        else if (busy) op = stand(ART.chant, xs[i], band.floorY, this.frame(ART.chant, this.t + i * 370));
        else op = stand({ sprite: def.sprite, anim: 'walk' }, xs[i], band.floorY, 0);
      } else {
        op = stand(ref, xs[i], band.floorY, this.frame(ref, this.t + i * 370));
      }
      this.kobold(`${band.room}:w${i}`, op, stars[i]);
    }
  }

  /** Haulers walk in from the door, work at the far end, and carry the load back out. */
  haul(band: Band) {
    const def = roomDef(band.room)!;
    if (def.motion.kind !== 'haul') return;
    const n = Math.min(working(this.state, band.room), MAX_VISIBLE_PER_WORKER);
    if (n === 0) return;
    const stars = namedIn(this.state, band.room);
    const fw = drawnSize(def.sprite).w;
    const from = band.doorX + 2;
    const to = Math.max(from + 16, band.wallX - digZone(spare(this.state, band.room)) - fw);
    const walkMs = ((to - from) / (def.motion.speed * OLD_SPEED_SCALE)) * 1000;
    const cycle = 2 * walkMs + HAUL_WORK_MS;
    for (let i = 0; i < n; i++) {
      const p = (this.t + (cycle * i) / n) % cycle;
      let op: DrawOp;
      if (p < walkMs) {
        const ref = { sprite: def.sprite, anim: 'walk' };
        op = stand(ref, from + (to - from) * (p / walkMs), band.floorY, this.frame(ref, this.t + i * 130));
      } else if (p < walkMs + HAUL_WORK_MS) {
        const ref = { sprite: def.sprite, anim: 'work' };
        op = stand(ref, to, band.floorY, this.frame(ref, this.t + i * 370));
      } else {
        const ref = { sprite: def.sprite, anim: 'carry' };
        const q = (p - walkMs - HAUL_WORK_MS) / walkMs;
        op = stand(ref, to - (to - from) * q, band.floorY, this.frame(ref, this.t + i * 130), true);
      }
      this.kobold(`${band.room}:w${i}`, op, stars[i]);
    }
  }

  /** The den: the kobolds with no job sleep or stand about, and the spare ones dig. */
  den(band: Band) {
    const stars = namedIn(this.state, 'idle');
    const n = Math.min(this.state.idle + stars.length, MAX_VISIBLE_PER_WORKER);
    const xs = this.slots(band, n, 48);
    for (let i = 0; i < n; i++) {
      // every other one is asleep; the rest stand about, now and then turning round
      const asleep = i % 2 === 1;
      const flip = !asleep && Math.floor((this.t + i * 2300) / 5000) % 2 === 1;
      const op = stand(asleep ? ART.sleep : ART.stand, xs[i], band.floorY, 0, flip);
      this.kobold(`idle:${i}`, op, stars[i]);
    }
  }

  lair(band: Band) {
    const state = this.state;
    const t = this.t;
    const floor = band.floorY;
    // the pile grows with the hoard's worth; silver and gold show once they're a real part of it
    const worth = hoardValue(state);
    const size = hoardSize(worth);
    const { w: hw, h: hh } = drawnSize('hoard');
    const hx = HOARD_X - hw / 2;
    const hy = floor + 2 - hh;
    // The Kogoat's pile by the door, and the goat on it while it's in the lair
    const goat = kogoatActive(state);
    const pile = goat ? pilePaces(state) : 0;
    const gp = drawnSize('goat-pile');
    if (pile > 0) {
      // the richest thing in it shows on top
      const p = state.legacy.kogoat.pile;
      const top = pileGems(state) > 0 ? 'gems' : p.platinum > 0 ? 'platinum' : p.gold > 0 ? 'gold' : p.silver > 0 ? 'silver' : 'copper';
      this.ops.push({ sprite: 'goat-pile', anim: top, frame: pileFrame(pile), x: PILE_X - gp.w / 2, y: floor + 2 - gp.h });
    }
    const goatW = drawnSize('kogoat').w;
    if (goat && kogoatBuried(state, t)) {
      this.ops.push(stand({ sprite: 'kogoat', anim: 'buried' }, PILE_X - goatW / 2, floor - Math.max(0, pileHeight(pile) - 6), 0));
    } else if (goat && state.kogoat.room === 'lair') {
      // it stares; now and then its pupils begin to vibrate
      const vibrate = t % 9000 > 7000 ? Math.floor(t / 125) % 2 : 0;
      const ev = Math.min(5, state.legacy.kogoat.evolution);
      this.ops.push(stand({ sprite: 'kogoat', anim: `form${ev}` }, PILE_X - goatW / 2, floor - pileHeight(pile), vibrate));
    }

    this.ops.push({ sprite: 'hoard', anim: 'sizes', frame: size, x: hx, y: hy });
    if (worth > 0 && (state.res.silver * 10 + state.res.platinum * 1000) / worth >= METAL_SHARE) this.ops.push({ sprite: 'metals', anim: 'silver', frame: size, x: hx, y: hy });
    if (worth > 0 && (state.res.gold * 100) / worth >= METAL_SHARE) this.ops.push({ sprite: 'metals', anim: 'gold', frame: size, x: hx, y: hy });
    const { rx, ry } = pileShape(size);
    const pileTop = floor + 2 - 2 - ry;

    // Egg or dragon on top of the hoard
    const hatched = state.dragon.hatched;
    const spriteId = hatched ? look(state.dragon.size).sprite : 'egg';
    const sp = SPRITES[spriteId];
    let dragonLeft = HOARD_X;
    // away raiding: the pile sits unguarded
    if (sp && !(hatched && state.dragon.raid)) {
      const { w, h } = drawnSize(spriteId);
      let anim: string;
      let frame: number;
      if (!hatched) {
        // the egg sits still, then wobbles for two seconds every eight
        anim = 'wobble';
        const inCycle = t % 8000;
        frame = inCycle < 2000 ? frameAt(spriteId, anim, inCycle) : 0;
      } else {
        anim = t % DRAGON_CYCLE_MS < DRAGON_SNORE_MS ? 'snore' : 'count';
        frame = frameAt(spriteId, anim, t);
      }
      const sink = !hatched ? 10 : Math.round(h * 0.12);
      dragonLeft = Math.round(HOARD_X - w / 2);
      this.ops.push({ sprite: spriteId, anim, frame, x: dragonLeft, y: pileTop - h + sink });
    }

    // The Chief hauls copper alone while it's still an egg, then stands by the hoard giving orders,
    // and every so often goes over to pat the dragon while it snores.
    if (state.chief) {
      const standX = HOARD_X - rx - 52;
      if (!hatched) {
        const from = band.doorX + 2;
        const to = Math.max(from + 16, standX);
        const pickup = animLength(ART.pickup.sprite, ART.pickup.anim);
        const walk = ((to - from) / CHIEF_SPEED) * 1000;
        const cycle = pickup + 2 * walk;
        const p = t % cycle;
        let op: DrawOp;
        if (p < pickup) op = stand(ART.pickup, from, floor, this.frame(ART.pickup, p));
        else if (p < pickup + walk) op = stand(ART.chiefCarry, from + (to - from) * ((p - pickup) / walk), floor, this.frame(ART.chiefCarry, t));
        else op = stand(ART.chiefWalk, to - (to - from) * ((p - pickup - walk) / walk), floor, this.frame(ART.chiefWalk, t), true);
        this.kobold('chief', op);
      } else {
        // the hand lands on the dragon's flank (or the near side of the pile, if it's away)
        const patX = Math.max(standX, Math.min(dragonLeft + 8, HOARD_X) - PAT_CONTACT[0]);
        const patLen = animLength(ART.pat.sprite, ART.pat.anim) * PAT_TIMES;
        const p = t % DRAGON_CYCLE_MS;
        const s0 = PAT_AT_MS, s1 = s0 + PAT_WALK_MS, s2 = s1 + patLen, s3 = s2 + PAT_WALK_MS;
        let op: DrawOp;
        if (p < s0 || p >= s3) op = stand(ART.chiefDirect, standX, floor, this.frame(ART.chiefDirect, t));
        else if (p < s1) op = stand(ART.chiefWalk, standX + (patX - standX) * ((p - s0) / PAT_WALK_MS), floor, this.frame(ART.chiefWalk, t));
        else if (p < s2) op = stand(ART.pat, patX, floor, this.frame(ART.pat, p - s1));
        else op = stand(ART.chiefWalk, patX - (patX - standX) * ((p - s2) / PAT_WALK_MS), floor, this.frame(ART.chiefWalk, t), true);
        this.kobold('chief', op);
      }
    }

    this.diggers(band, namedIn(state, 'lair'));
  }

  /** The Kogoat wandering a room other than the lair. */
  goatIn(band: Band) {
    const state = this.state;
    if (!kogoatActive(state) || kogoatBuried(state, this.t) || state.kogoat.room !== band.room) return;
    const ev = Math.min(5, state.legacy.kogoat.evolution);
    const vibrate = this.t % 9000 > 7000 ? Math.floor(this.t / 125) % 2 : 0;
    this.ops.push(stand({ sprite: 'kogoat', anim: `form${ev}` }, band.wallX - digZone(spare(state, band.room)) - 40, band.floorY, vibrate, true));
  }
}

export function buildScene(state: GameState, nowMs: number): Scene {
  const step = stepMs(state.settings.motion);
  const t = Math.floor(nowMs / step) * step;
  const b = new SceneBuilder(state, t, state.settings.motion === 'low');
  const bands = layout(state);
  for (const band of bands) {
    if (!band.open) continue;
    if (band.room === 'lair') {
      b.lair(band);
      continue;
    }
    b.goatIn(band);
    if (band.room === 'den') b.den(band);
    else if (roomDef(band.room)?.motion.kind === 'haul') b.haul(band);
    else b.station(band);
    b.diggers(band);
  }
  return { bands, ops: b.ops, speakers: b.speakers };
}

/** A cheap fingerprint of a scene, to skip redraws when nothing moved. */
export function sceneKey(bands: Band[], ops: DrawOp[]): string {
  let s = '';
  for (const b of bands) s += b.key;
  s += '|';
  for (const o of ops) s += `${o.sprite}${o.anim}${o.frame},${o.x},${o.y}${o.flip ? 'f' : ''};`;
  return s;
}

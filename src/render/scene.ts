// Works out what to draw at a given moment. Pure: no DOM, no canvas.
// The renderer compares the result with the previous one and only redraws
// the canvas when something actually changed.
//
// The scene is a cutaway: the dragon's lair on top, every other room stacked
// beneath it (see layout.ts). Each room shows its kobolds at their job, and
// its spare kobolds digging at the dig face on its right.

import { hasStat, kindOfDragon } from '../game/kinds';
import { nth } from '../game/dice';
import { GEMS, HOARD_SIZE_THRESHOLDS, kindOf } from '../game/data';
import { look } from '../game/dragon';
import { digBlocked, hoardValue } from '../game/economy';
import { inRoom, refitting, spare, subroomIn, working } from '../game/rooms';
import { kogoatActive, kogoatBuried, kogoatOfAges, pileGems, pilePaces } from '../game/kogoat';
import { spendablePoints } from '../game/legacy';
import { TUNING } from '../game/tuning';
import { namedIn } from '../game/named';
import { ratio, tiers } from '../game/shaman';
import type { GameState, MotionSetting, NamedKobold } from '../game/state';
import { type Band, layout } from './layout';
import {
  BENCH_OFFSET,
  CHIEF_HAT,
  CHOP_POINT,
  DIG_WALL_X,
  drawnSize,
  GOAT_BURIED,
  GOAT_FORMS,
  GRUB_OFFSET,
  HOARD,
  HOARD_LAYERS,
  HOARD_SIZES,
  type HatDef,
  type KoboldStrip,
  LOADS,
  NAMED_HATS,
  PAT_CONTACT,
  PILE_LIFT,
  PILE_SIZES,
  type Point,
  QUARRY_HOLE_OFFSET,
  SHRINE_GLOW_AT,
  SPRITES,
  TREE_STEM_X,
  type PILE_MATERIALS,
} from './manifest';

export interface DrawOp {
  sprite: string;
  anim: string;
  frame: number;
  x: number;
  y: number;
  flip?: boolean;
  /** A colour painted over the sprite, keeping its light and dark (the dragon's kind). */
  tint?: string;
  /** Ops in a row sharing a group are drawn once into a cached picture and reused while they don't change (the hoard's layers). */
  group?: string;
}

/** A kobold that can make a noise: where a bubble's tail tip goes, and which way it faces. */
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

/** Most kobolds shown at a room's job, and digging at its dig face, to keep it readable and cheap. */
export const MAX_VISIBLE_PER_WORKER = 6;
export const MAX_VISIBLE_DIGGERS = 3;
/** Diggers stand this far apart at the dig face. */
const DIGGER_GAP = 30;
/** How long a hauler spends at their job before carrying the load back. */
const HAUL_WORK_MS = 3000;
/** Each shaman screams about this often while there's metal to refine. */
const SCREAM_EVERY_MS = 12000;
/** The dragon snores for 20 seconds, then counts coins for 8. */
const DRAGON_CYCLE_MS = 28000;
const DRAGON_SNORE_MS = 20000;
/** After hatching, the Chief gives orders, then now and then goes and pats the dragon while it snores. */
const PAT_AT_MS = 6000;
const PAT_TIMES = 2;
/** The front digger props up the ceiling about this often, and the post stands at the face a while after. */
const PROP_EVERY_MS = 60000;
const POST_STAYS_MS = 20000;
/** A back digger digs this long between trips with the rubble basket. */
const RUBBLE_DIG_MS = 8000;
/** Den kobolds change between sleeping, eating and standing about this often. */
const DEN_TURN_MS = 20000;
/** A herder pats a grub about this often. */
const GRUB_PAT_EVERY_MS = 30000;
/** The mushroom tree stands this long, then lies felled for the rest of the cycle. */
const TREE_CYCLE_MS = 40000;
const TREE_STANDS_MS = 30000;
/** Chance a lab pour goes wrong. */
const EXPLODE_CHANCE = 1 / 200;
const HOARD_X = 250; // centre of the hoard
const PILE_AT = 350; // left edge of the workshop's pile, past the hoard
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
export function animLength(sprite: string, anim = 'main'): number {
  const a = SPRITES[sprite]?.animations[anim];
  if (!a) return 0;
  if (a.durations) return a.durations.reduce((s, d) => s + d, 0);
  return a.fps > 0 ? (a.frames / a.fps) * 1000 : 0;
}

/** Whole frames played `t` ms into a looping strip, and the frame showing. */
function framesIn(sprite: string, anim: string, t: number): { k: number; frame: number } {
  const a = SPRITES[sprite]?.animations[anim];
  if (!a || a.frames <= 1) return { k: 0, frame: 0 };
  const total = animLength(sprite, anim);
  if (total <= 0) return { k: 0, frame: 0 };
  const loops = Math.floor(Math.max(0, t) / total);
  let p = Math.max(0, t) - loops * total;
  const ds = a.durations ?? Array<number>(a.frames).fill(total / a.frames);
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i] ?? 0;
    if (p < d) return { k: loops * a.frames + i, frame: i };
    p -= d;
  }
  return { k: loops * a.frames + a.frames - 1, frame: a.frames - 1 };
}

/**
 * The frame showing `t` ms into an animation. Strips with per-frame timings hold their first
 * frame on low motion, rather than jumping about once a second; one-shots hold their last.
 */
export function frameAt(sprite: string, anim: string, t: number, low = false): number {
  const a = SPRITES[sprite]?.animations[anim];
  if (!a || a.frames <= 1) return 0;
  if (a.durations) {
    if (low) return 0;
    if (a.loop === false && t >= animLength(sprite, anim)) return a.frames - 1;
    return framesIn(sprite, anim, t).frame;
  }
  if (a.fps <= 0) return 0;
  return Math.floor((Math.max(0, t) / 1000) * a.fps) % a.frames;
}

/** How long a walking strip takes to cover `dist` pixels, moving its own step on each frame. */
export function walkMs(sprite: string, dist: number): number {
  const a = SPRITES[sprite]?.animations.main;
  if (!a?.move) return 0;
  const frames = Math.ceil(Math.abs(dist) / a.move);
  return frames * (animLength(sprite) / a.frames);
}

/** How far a walking strip has gone `t` ms in (whole frames only, so the feet don't slide), and its frame. */
export function walkAt(sprite: string, t: number, dist: number, low = false): { dx: number; frame: number } {
  const a = SPRITES[sprite]?.animations.main;
  const { k, frame } = framesIn(sprite, 'main', t);
  return { dx: Math.min(Math.abs(dist), k * (a?.move ?? 0)), frame: low ? 0 : frame };
}

/** A strip's point for a frame, mirrored when flipped, in scene pixels. */
function pointOf(op: DrawOp, p: Point): { x: number; y: number } {
  const d = SPRITES[op.sprite];
  const k = d?.scale ?? 1;
  const fx = op.flip ? (d?.frameW ?? 0) - 1 - p[0] : p[0];
  return { x: op.x + fx * k, y: op.y + p[1] * k };
}

export function headOf(op: DrawOp): { x: number; y: number } | null {
  const h = SPRITES[op.sprite]?.animations[op.anim]?.heads?.[op.frame];
  return h ? pointOf(op, h) : null;
}

export function handOf(op: DrawOp): { x: number; y: number } | null {
  const h = SPRITES[op.sprite]?.animations[op.anim]?.hands?.[op.frame];
  return h ? pointOf(op, h) : null;
}

/** The op that stands a sprite's feet on `floorY`, with its frame box starting at `x`. */
function stand(sprite: string, x: number, floorY: number, frame: number, flip = false, anim = 'main'): DrawOp {
  const d = SPRITES[sprite];
  const k = d?.scale ?? 1;
  const feet = d?.feet ?? (d?.frameH ?? 0) - 1;
  return { sprite, anim, frame, x: Math.round(x), y: Math.round(floorY - (feet + 1) * k), flip: flip || undefined };
}

/** A hat on a kobold, from the head point and the hat's offset; mirrored with the kobold. */
export function hatOp(h: HatDef, o: DrawOp): DrawOp | null {
  const sprite = SPRITES[o.sprite];
  const head = sprite?.animations[o.anim]?.heads?.[o.frame];
  if (!sprite || !head) return null;
  const fw = sprite.frameW;
  const x = o.flip ? o.x + (fw - 1 - head[0]) - h.offset[0] - h.w + 1 : o.x + head[0] + h.offset[0];
  return { sprite: h.sprite, anim: 'main', frame: 0, x, y: o.y + head[1] + h.offset[1], flip: o.flip };
}

/** Where a bubble's tail tip goes: just above the head, and above any hat. */
export function bubblePoint(o: DrawOp, h?: HatDef): { x: number; y: number } | null {
  const head = headOf(o);
  if (!head) return null;
  let y = head.y - 5;
  if (h) y = Math.min(y, head.y + h.offset[1] - 2);
  return { x: head.x + (o.flip ? -2 : 2), y };
}

/** Whether the shamans have metal to work, and which (the highest step with enough). */
function refiningMetal(state: GameState): string | null {
  const r = ratio(state);
  const steps = tiers(state).filter(([from]) => (state.res[from] ?? 0) >= r);
  return steps.at(-1)?.[0] ?? null;
}

/** A repeatable 0..1 from a few whole numbers. */
function hash(a: number, b: number, c = 0): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function roomSeed(room: string): number {
  let h = 0;
  for (let i = 0; i < room.length; i++) h = (h * 31 + room.charCodeAt(i)) | 0;
  return h;
}

/** Which size of Cesrium pile the Kogoat of Ages sits on (−1: none, there's none to spend). */
export function cesriumPileSize(state: GameState): number {
  const c = spendablePoints(state);
  let size = -1;
  TUNING.kogoat.cesriumPile.forEach((at, i) => {
    if (c >= at) size = i;
  });
  return size;
}

/** The rubble pile sits this far behind the last digger. */
const RUBBLE_BEHIND = 40;
/** Room left clear in front of the dig face for the diggers and their rubble pile, when there are any. */
function digZone(n: number): number {
  return n > 0 ? DIG_WALL_X + DIGGER_GAP * (Math.min(n, MAX_VISIBLE_DIGGERS) - 1) + RUBBLE_BEHIND + 24 : 8;
}

/** The hoard's pieces of each kind: coins and gems. */
function hoardPieces(state: GameState): Record<(typeof PILE_MATERIALS)[number], number> {
  let gems = 0;
  for (const g of GEMS) gems += state.gems[g.id] ?? 0;
  return {
    copper: state.res.copper ?? 0,
    silver: state.res.silver ?? 0,
    gold: state.res.gold ?? 0,
    platinum: state.res.platinum ?? 0,
    gems,
  };
}

/** What the hoard looks like: its size, the metal underneath, each kind's coverage (0 to 5) and its sparkle (1 to 3). */
export function hoardLook(state: GameState): {
  size: (typeof HOARD_SIZES)[number];
  base: string;
  levels: Record<string, number>;
  sparkle: number;
} {
  const size = nth(HOARD_SIZES, Math.min(hoardSize(hoardValue(state)), HOARD_SIZES.length - 1));
  const pieces = hoardPieces(state);
  const total = Object.values(pieces).reduce((s, v) => s + v, 0);
  const levels: Record<string, number> = {};
  for (const m of HOARD_LAYERS) levels[m] = total > 0 && pieces[m] > 0 ? Math.max(1, Math.min(5, Math.ceil((pieces[m] / total) * 5))) : 0;
  const metals = ['copper', 'silver', 'gold', 'platinum'] as const;
  let base: (typeof metals)[number] = 'copper';
  for (const m of metals) if (pieces[m] > pieces[base]) base = m;
  if (total > 0 && metals.every((m) => pieces[m] === 0)) base = 'platinum';
  const rich = total > 0 ? (pieces.gold + pieces.platinum + pieces.gems) / total : 0;
  const mixed = total > 0 ? 1 - pieces.copper / total : 0;
  // a shiny kind of dragon: as much sparkle as there is
  const sparkle = rich >= 0.2 || (state.dragon.hatched && hasStat(state, 'shiny')) ? 3 : mixed >= 0.03 ? 2 : 1;
  return { size, base, levels, sparkle };
}

interface KoboldOpts {
  hat?: HatDef;
  load?: { sprite: string; w: number; h: number };
  /** False while a kobold can't make a noise (a shaman mid-scream). */
  speaks?: boolean;
}

class SceneBuilder {
  ops: DrawOp[] = [];
  speakers: Speaker[] = [];
  constructor(
    readonly state: GameState,
    readonly t: number,
    readonly low: boolean,
  ) {}

  /** Add a kobold: its strip (in layers if it carries something), its hat, and it as someone who can make a noise. */
  kobold(id: string, op: DrawOp, o: KoboldOpts = {}) {
    this.ops.push(op);
    if (o.load) {
      const hand = handOf(op);
      const arm = `${op.sprite}_arm`;
      if (hand)
        this.ops.push({
          sprite: o.load.sprite,
          anim: 'main',
          frame: 0,
          x: Math.round(hand.x - o.load.w / 2),
          y: Math.round(hand.y - o.load.h / 2),
          flip: op.flip,
        });
      if (SPRITES[arm]) this.ops.push({ ...op, sprite: arm });
    }
    if (o.hat) {
      const h = hatOp(o.hat, op);
      if (h) this.ops.push(h);
    }
    if (o.speaks === false) return;
    const p = bubblePoint(op, o.hat);
    if (p) this.speakers.push({ id, x: p.x, y: p.y, right: !op.flip });
  }

  frame(sprite: string, t: number) {
    return frameAt(sprite, 'main', t, this.low);
  }

  /** A named kobold's hat, if they have one. */
  hatOf(star?: NamedKobold): HatDef | undefined {
    return star ? NAMED_HATS[((star.look % NAMED_HATS.length) + NAMED_HATS.length) % NAMED_HATS.length] : undefined;
  }

  /** Where a room's workers stand, spread across the floor short of the dig face; fewer if they don't fit `minGap` apart. */
  slots(band: Band, n: number, minGap: number, reserve = 64, maxGap = 40): number[] {
    const from = band.doorX + 6;
    const to = Math.max(from, band.wallX - digZone(spare(this.state, band.room)) - reserve);
    const fit = Math.max(1, Math.floor((to - from) / minGap) + 1);
    const m = Math.min(n, fit);
    const gap = m > 1 ? Math.max(minGap, Math.min(maxGap, (to - from) / (m - 1))) : 0;
    return Array.from({ length: m }, (_, i) => from + i * gap);
  }

  /** The spare kobolds digging at a room's dig face, or sitting it out when digging is blocked. */
  diggers(band: Band, stars: NamedKobold[] = []) {
    const n = Math.min(spare(this.state, band.room), MAX_VISIBLE_DIGGERS);
    if (n === 0) return;
    const blocked = digBlocked(this.state, band.room);
    const xs = Array.from({ length: n }, (_, i) => band.wallX - DIG_WALL_X - i * DIGGER_GAP);
    const pileX = Math.max(band.doorX + 40, nth(xs, n - 1) - RUBBLE_BEHIND);
    this.ops.push(stand('rubble_pile', pileX, band.floorY, 0));
    const seed = roomSeed(band.room);
    for (const [i, x] of xs.entries()) {
      const id = `${band.room}:d${i}`;
      const hat = this.hatOf(stars[i]);
      if (blocked) {
        this.kobold(id, stand('kobold_sit_wait', x, band.floorY, this.frame('kobold_sit_wait', this.t + i * 400)), { hat });
        continue;
      }
      if (i === 0) {
        // now and then the front digger props up the ceiling with a timber post, which stands there a while
        const p = (this.t + (seed & 0xffff)) % PROP_EVERY_MS;
        const prop = animLength('kobold_prop_ceiling');
        if (p < prop + POST_STAYS_MS && p >= prop) this.ops.push(stand('timber_post', x, band.floorY, 0));
        if (p < prop) {
          this.kobold(id, stand('kobold_prop_ceiling', x, band.floorY, frameAt('kobold_prop_ceiling', 'main', p, this.low)), { hat });
          continue;
        }
      }
      if (i === n - 1 && n >= 2) {
        // the back digger takes turns carrying rubble to the pile behind
        const to = pileX + 20;
        const dist = x - to;
        const out = walkMs('kobold_walk_carry_basket', dist);
        const back = walkMs('kobold_walk', dist);
        const cycle = RUBBLE_DIG_MS + out + back;
        const p = (this.t + i * 1300) % cycle;
        if (p >= RUBBLE_DIG_MS && p < RUBBLE_DIG_MS + out) {
          const w = walkAt('kobold_walk_carry_basket', p - RUBBLE_DIG_MS, dist, this.low);
          this.kobold(id, stand('kobold_walk_carry_basket', x - w.dx, band.floorY, w.frame, true), { hat, load: LOADS.basket });
          continue;
        }
        if (p >= RUBBLE_DIG_MS + out) {
          const w = walkAt('kobold_walk', p - RUBBLE_DIG_MS - out, dist, this.low);
          this.kobold(id, stand('kobold_walk', to + w.dx, band.floorY, w.frame), { hat });
          continue;
        }
      }
      this.kobold(id, stand('kobold_dig_claws', x, band.floorY, this.frame('kobold_dig_claws', this.t + i * 170)), { hat });
    }
  }

  fields(band: Band) {
    const n = Math.min(working(this.state, band.room), MAX_VISIBLE_PER_WORKER);
    const stars = namedIn(this.state, band.room);
    const xs = this.slots(band, n, 44, 64, 56);
    xs.forEach((x, i) => {
      this.ops.push(stand('moss_patch', x + 13, band.floorY, 0));
      this.kobold(`${band.room}:w${i}`, stand('kobold_moss_pluck', x, band.floorY, this.frame('kobold_moss_pluck', this.t + i * 230)), {
        hat: this.hatOf(stars[i]),
      });
    });
  }

  pens(band: Band) {
    const n = Math.min(working(this.state, band.room), MAX_VISIBLE_PER_WORKER);
    if (n === 0) return;
    const stars = namedIn(this.state, band.room);
    const end = band.wallX - digZone(spare(this.state, band.room));
    const xs = this.slots(band, n, 24, Math.max(64, (end - band.doorX) * 0.45), 34);
    const fenceX = nth(xs, xs.length - 1) + 44;
    // grubs wiggle in the pen behind the fence
    const grubs = Math.min(n, 4);
    const penW = Math.max(64, end - fenceX);
    for (let g = 0; g < grubs; g++) {
      const gx = fenceX + 8 + ((penW - 64) * (g + 0.5)) / grubs;
      this.ops.push(stand('grub_wiggle', gx, band.floorY, this.frame('grub_wiggle', this.t + g * 230), g % 2 === 1));
    }
    for (let x = fenceX; x < end; x += 64) this.ops.push(stand('pen_fence', x, band.floorY, 0));
    // now and then the first herder pats a grub of their own
    const pat = (this.t + (roomSeed(band.room) & 0xffff)) % GRUB_PAT_EVERY_MS;
    const patLen = animLength('kobold_grub_pat') * 2;
    xs.forEach((x, i) => {
      const hat = this.hatOf(stars[i]);
      if (i === 0 && pat < patLen) {
        this.ops.push(stand('grub_wiggle', x + GRUB_OFFSET[0], band.floorY, this.frame('grub_wiggle', this.t)));
        this.kobold(`${band.room}:w${i}`, stand('kobold_grub_pat', x, band.floorY, this.frame('kobold_grub_pat', pat)), { hat });
      } else {
        this.kobold(
          `${band.room}:w${i}`,
          stand('kobold_pens_toss_greens', x, band.floorY, this.frame('kobold_pens_toss_greens', this.t + i * 210)),
          { hat },
        );
      }
    });
  }

  lab(band: Band) {
    const n = Math.min(working(this.state, band.room), MAX_VISIBLE_PER_WORKER);
    const stars = namedIn(this.state, band.room);
    const xs = this.slots(band, n, 92, 96, 100);
    const pour = animLength('kobold_lab_pour');
    const blast = animLength('kobold_lab_explosion');
    xs.forEach((x, i) => {
      this.ops.push(stand('lab_bench', x + BENCH_OFFSET, band.floorY, 0));
      // once in a while a pour goes wrong: the blast plays out, then back to pouring
      const tt = this.t + i * 290;
      const k = Math.floor(tt / pour);
      let boom = -1;
      for (let j = k - Math.ceil(blast / pour); j <= k; j++) if (hash(i, j, 7) < EXPLODE_CHANCE && tt - j * pour < blast) boom = j;
      const op =
        boom >= 0
          ? stand('kobold_lab_explosion', x, band.floorY, frameAt('kobold_lab_explosion', 'main', tt - boom * pour, this.low))
          : stand('kobold_lab_pour', x, band.floorY, this.frame('kobold_lab_pour', tt));
      this.kobold(`${band.room}:w${i}`, op, { hat: this.hatOf(stars[i]) });
    });
  }

  shrine(band: Band) {
    const n = Math.min(working(this.state, band.room), MAX_VISIBLE_PER_WORKER);
    const stars = namedIn(this.state, band.room);
    const xs = this.slots(band, n, 30, 64, 40);
    const metal = refiningMetal(this.state);
    const first = xs[0];
    const last = xs.at(-1);
    const mid = first !== undefined && last !== undefined ? (first + last) / 2 : band.doorX + 40;
    const circle = stand('shrine_circle', mid - 2, band.floorY, 0);
    this.ops.push(circle);
    if (metal && SPRITES[`shrine_glow_${metal}`]) {
      const g = `shrine_glow_${metal}`;
      this.ops.push({
        sprite: g,
        anim: 'main',
        frame: this.frame(g, this.t),
        x: circle.x + SHRINE_GLOW_AT[0],
        y: circle.y + SHRINE_GLOW_AT[1],
      });
    }
    const scream = animLength('shaman_scream_with_staff');
    xs.forEach((x, i) => {
      // shamans chant, and scream in short staggered bursts while there's metal to refine.
      // A scream is the shaman's own: it never sets off a noise, and a screaming shaman can't echo one.
      const phase = (this.t + i * 1700 + (i * SCREAM_EVERY_MS) / Math.max(1, n)) % SCREAM_EVERY_MS;
      const hat = this.hatOf(stars[i]);
      if (metal && phase < scream)
        this.kobold(
          `${band.room}:w${i}`,
          stand('shaman_scream_with_staff', x, band.floorY, this.frame('shaman_scream_with_staff', phase)),
          { hat, speaks: false },
        );
      else if (metal)
        this.kobold(
          `${band.room}:w${i}`,
          stand('shaman_chant_with_staff', x, band.floorY, this.frame('shaman_chant_with_staff', this.t + i * 370)),
          { hat },
        );
      else this.kobold(`${band.room}:w${i}`, stand('shaman_chant_with_staff', x, band.floorY, 0), { hat });
    });
  }

  /**
   * Haulers walk in from the door, work at their spot, and walk back out: woodcutters chop at the
   * mushroom tree and carry a sack, quarriers pick at a hole and carry rubble, explorers come home
   * with a find, pack and head out again.
   */
  haul(band: Band, kind: 'grove' | 'quarry' | 'expedition') {
    const n = Math.min(working(this.state, band.room), MAX_VISIBLE_PER_WORKER);
    if (n === 0) return;
    const stars = namedIn(this.state, band.room);
    const from = band.doorX + 2;
    const end = band.wallX - digZone(spare(this.state, band.room));
    let spots: number[];
    if (kind === 'grove') {
      // the felled tree lies to the right of its stump, so keep it clear of the dig face
      const stem = Math.max(from + 90, end - 120);
      const standing = this.t % TREE_CYCLE_MS < TREE_STANDS_MS;
      this.ops.push(stand(standing ? 'mushroom_tree_standing' : 'mushroom_tree_felled', stem - TREE_STEM_X, band.floorY, 0));
      spots = Array.from({ length: n }, (_, i) => stem - CHOP_POINT[0] - (i % 3) * 14);
    } else {
      const last = end - (kind === 'quarry' ? 64 + QUARRY_HOLE_OFFSET : 64);
      spots = Array.from({ length: n }, (_, i) => Math.max(from + 16, last - (i % 4) * 40));
      if (kind === 'quarry')
        for (const s of new Set(spots))
          this.ops.push({ sprite: 'quarry_hole', anim: 'main', frame: 0, x: s + QUARRY_HOLE_OFFSET, y: band.floorY - 60 });
    }
    const inStrip: KoboldStrip = kind === 'expedition' ? 'kobold_expedition_return' : 'kobold_walk';
    const workStrip: KoboldStrip =
      kind === 'grove' ? 'kobold_mushroom_chop' : kind === 'quarry' ? 'kobold_deephole_pick' : 'kobold_expedition_pack';
    const outStrip: KoboldStrip =
      kind === 'grove' ? 'kobold_walk_carry_front' : kind === 'quarry' ? 'kobold_walk_carry_basket' : 'kobold_walk';
    const load = kind === 'grove' ? LOADS.sack : kind === 'quarry' ? LOADS.basket : undefined;
    const workMs = kind === 'expedition' ? animLength(workStrip) : HAUL_WORK_MS;
    for (const [i, spot] of spots.entries()) {
      const dist = Math.max(0, spot - from);
      const inMs = walkMs(inStrip, dist);
      const outMs = walkMs(outStrip, dist);
      const cycle = inMs + workMs + outMs;
      const p = (this.t + (cycle * i) / n) % cycle;
      const hat = this.hatOf(stars[i]);
      const id = `${band.room}:w${i}`;
      if (p < inMs) {
        const w = walkAt(inStrip, p, dist, this.low);
        this.kobold(id, stand(inStrip, from + w.dx, band.floorY, w.frame), { hat });
      } else if (p < inMs + workMs) {
        const q = p - inMs;
        const f = kind === 'expedition' ? frameAt(workStrip, 'main', q, this.low) : this.frame(workStrip, this.t + i * 170);
        this.kobold(id, stand(workStrip, spot, band.floorY, f), { hat });
      } else {
        const w = walkAt(outStrip, p - inMs - workMs, dist, this.low);
        this.kobold(id, stand(outStrip, spot - w.dx, band.floorY, w.frame, true), { hat, load });
      }
    }
  }

  /** The den: the kobolds with no job take turns sleeping in bed, eating and standing about; the spare ones dig. */
  den(band: Band) {
    const stars = namedIn(this.state, 'idle');
    const n = Math.min(this.state.idle + stars.length, MAX_VISIBLE_PER_WORKER);
    const xs = this.slots(band, n, 62, 64, 66);
    xs.forEach((x, i) => {
      this.ops.push(stand('bed_den', x, band.floorY, 0));
      const turn = Math.floor((this.t + i * 6700) / DEN_TURN_MS) % 3;
      const strip: KoboldStrip = turn === 0 ? 'kobold_den_sleep' : turn === 1 ? 'kobold_den_eat' : 'kobold_stand';
      const flip = turn === 2 && Math.floor((this.t + i * 2300) / 5000) % 2 === 1;
      this.kobold(`idle:${i}`, stand(strip, x, band.floorY, this.frame(strip, this.t + i * 310), flip), { hat: this.hatOf(stars[i]) });
    });
  }

  /** The Kogoat, standing in a room or on its pile; it stares, and now and then its pupils vibrate. */
  goat(x: number, floorY: number, lift: number, flip = false) {
    const form = GOAT_FORMS[Math.min(GOAT_FORMS.length - 1, this.state.legacy.kogoat.evolution)];
    const vibrate = this.t % 9000 > 7000;
    const sprite = vibrate ? `kogoat_${form}_vibrate` : `kogoat_${form}`;
    const w = drawnSize(sprite).w;
    this.ops.push(stand(sprite, x - w / 2, floorY - lift, vibrate ? this.frame(sprite, this.t) : 0, flip));
  }

  lair(band: Band) {
    const state = this.state;
    const t = this.t;
    const floor = band.floorY;
    // The Kogoat's pile by the door, and the goat on it while it's in the lair (or buried in it)
    if (kogoatActive(state)) {
      const pile = pilePaces(state);
      const size = pile < 0.5 ? 0 : pile < 3 ? 1 : pile < 15 ? 2 : 3;
      if (kogoatBuried(state, t)) {
        const b = nth(GOAT_BURIED, Math.min(GOAT_BURIED.length - 1, state.legacy.kogoat.evolution));
        this.ops.push(stand(b, PILE_X - drawnSize(b).w / 2, floor, 0));
      } else if (kogoatOfAges(state)) {
        // the Kogoat of Ages' pile is drawn as the Cesrium there is to spend (spending it spends the pile)
        const c = cesriumPileSize(state);
        if (c >= 0) {
          const id = `pile_cesrium_${nth(PILE_SIZES, c)}`;
          this.ops.push(stand(id, PILE_X - drawnSize(id).w / 2, floor, this.frame(id, t)));
        }
        if (state.kogoat.room === 'lair') this.goat(PILE_X, floor, c >= 0 ? nth(PILE_LIFT, c) : 0);
      } else {
        if (pile > 0) {
          // the richest thing in it shows
          const p = state.legacy.kogoat.pile;
          const top =
            pileGems(state) >= 1 ? 'gems' : p.platinum >= 1 ? 'platinum' : p.gold >= 1 ? 'gold' : p.silver >= 1 ? 'silver' : 'copper';
          const id = `pile_${top}_${nth(PILE_SIZES, size)}`;
          this.ops.push(stand(id, PILE_X - drawnSize(id).w / 2, floor, 0));
        }
        if (state.kogoat.room === 'lair') this.goat(PILE_X, floor, pile > 0 ? nth(PILE_LIFT, size) : 0);
      }
    }

    // The hoard: the metal underneath, a layer for each kind it holds, and its sparkle
    const h = hoardLook(state);
    const info = HOARD[h.size];
    const hx = HOARD_X - info.frame / 2;
    const hy = floor - (info.bottom_row + 1);
    this.ops.push({ sprite: `hoard_${h.size}_base_${h.base}`, anim: 'main', frame: 0, x: hx, y: hy, group: 'hoard' });
    for (const m of HOARD_LAYERS) {
      const level = h.levels[m] ?? 0;
      if (level > 0) this.ops.push({ sprite: `hoard_${h.size}_${m}_${level}`, anim: 'main', frame: 0, x: hx, y: hy, group: 'hoard' });
    }
    const sp = `hoard_${h.size}_sparkle_${h.sparkle}`;
    this.ops.push({ sprite: sp, anim: 'main', frame: this.frame(sp, t), x: hx, y: hy });
    const pileTop = floor - info.pile_height;
    const hoardLeft = HOARD_X - info.pile_width / 2;

    // the workshop's pile, stacked at the far side of the hoard, glowing once it's hot
    const pile = state.craft.pile;
    if (pile && pile.sets >= 1) {
      this.ops.push(stand('rubble_pile', PILE_AT, floor, 0));
      if (pile.stage !== 'stack' && !(pile.stage === 'fire' && pile.fire >= TUNING.alloys.fireHours))
        this.ops.push(stand('shrine_glow_gold', PILE_AT, floor, this.frame('shrine_glow_gold', t)));
    }

    // Egg or dragon on top of the hoard (the dragon is still the older art)
    const hatched = state.dragon.hatched;
    const spriteId = hatched ? look(state.dragon.size).sprite : 'egg';
    const kind = hatched ? kindOfDragon(state) : undefined;
    let dragonLeft = HOARD_X;
    // away raiding: the pile sits unguarded
    if (SPRITES[spriteId] && !(hatched && state.dragon.raid)) {
      const { w, h: dh } = drawnSize(spriteId);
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
      const sink = !hatched ? 6 : Math.round(dh * 0.12);
      dragonLeft = Math.round(HOARD_X - w / 2);
      this.ops.push({ sprite: spriteId, anim, frame, x: dragonLeft, y: pileTop - dh + sink, ...(kind ? { tint: kind.colour } : {}) });
    }

    // The Chief, in the top hat: hauls copper alone while it's still an egg, then stands by the hoard
    // giving orders, and every so often goes over to pat the dragon while it snores.
    if (state.chief) {
      const opts = { hat: CHIEF_HAT };
      const standX = Math.max(band.doorX + 40, hoardLeft - 52);
      if (!hatched) {
        const from = band.doorX + 2;
        const dist = Math.max(16, standX - from);
        const pickup = animLength('chief_pickup_copper');
        const walk = walkMs('kobold_walk', dist);
        const p = t % (pickup + 2 * walk);
        if (p < pickup) this.kobold('chief', stand('chief_pickup_copper', from, floor, this.frame('chief_pickup_copper', p)), opts);
        else if (p < pickup + walk) {
          const w = walkAt('kobold_walk', p - pickup, dist, this.low);
          this.kobold('chief', stand('kobold_walk', from + w.dx, floor, w.frame), opts);
        } else {
          const w = walkAt('kobold_walk', p - pickup - walk, dist, this.low);
          this.kobold('chief', stand('kobold_walk', from + dist - w.dx, floor, w.frame, true), opts);
        }
      } else {
        // the hand lands on the dragon's flank (or the near side of the pile, if it's away)
        const patX = Math.max(standX, Math.min(dragonLeft + 8, HOARD_X) - PAT_CONTACT[0]);
        const dist = patX - standX;
        const walk = walkMs('kobold_walk', dist);
        const patLen = animLength('chief_pat_dragon') * PAT_TIMES;
        const p = t % DRAGON_CYCLE_MS;
        const s0 = PAT_AT_MS,
          s1 = s0 + walk,
          s2 = s1 + patLen,
          s3 = s2 + walk;
        if (p < s0 || p >= s3) this.kobold('chief', stand('chief_point_orders', standX, floor, this.frame('chief_point_orders', t)), opts);
        else if (p < s1) {
          const w = walkAt('kobold_walk', p - s0, dist, this.low);
          this.kobold('chief', stand('kobold_walk', standX + w.dx, floor, w.frame), opts);
        } else if (p < s2) this.kobold('chief', stand('chief_pat_dragon', patX, floor, this.frame('chief_pat_dragon', p - s1)), opts);
        else {
          const w = walkAt('kobold_walk', p - s2, dist, this.low);
          this.kobold('chief', stand('kobold_walk', patX - w.dx, floor, w.frame, true), opts);
        }
      }
    }

    this.diggers(band, namedIn(state, 'lair'));
  }

  /** The rooms that open later (plan 2b): their workers at their posts. Stand-in poses until they get art of their own. */
  station(band: Band) {
    const strip = STATION_POSE[band.room] ?? 'kobold_stand';
    const n = Math.min(working(this.state, band.room), MAX_VISIBLE_PER_WORKER);
    const xs = this.slots(band, n, 40, 64, 52);
    xs.forEach((x, i) => {
      this.kobold(`${band.room}:w${i}`, stand(strip, x, band.floorY, this.frame(strip, this.t + i * 270), i % 2 === 1));
    });
  }

  /** A subroom's kobolds, in an alcove at the far end of their parent's floor, short of the dig face (or waiting there while it's fitted out). */
  subroom(band: Band) {
    const sub = subroomIn(this.state, band.room);
    if (!sub) return;
    const fitting = refitting(this.state, sub.id);
    const n = Math.min(fitting ? inRoom(this.state, sub.id) : working(this.state, sub.id), MAX_SUBROOM_SHOWN);
    const end = band.wallX - digZone(spare(this.state, band.room)) - 24;
    const strip: KoboldStrip = fitting ? 'kobold_sit_wait' : (STATION_POSE[sub.id] ?? 'kobold_stand');
    for (let i = 0; i < n; i++) {
      const x = Math.max(band.doorX + 6, end - i * 22);
      this.kobold(`${sub.id}:w${i}`, stand(strip, x, band.floorY, this.frame(strip, this.t + i * 290), i % 2 === 0));
    }
  }

  /** A room being fitted out: everyone put there sits by the door and waits. */
  waiting(band: Band) {
    const n = Math.min(inRoom(this.state, band.room), MAX_VISIBLE_PER_WORKER);
    const xs = this.slots(band, n, 36, 64, 40);
    xs.forEach((x, i) =>
      this.kobold(
        `${band.room}:w${i}`,
        stand('kobold_sit_wait', x, band.floorY, this.frame('kobold_sit_wait', this.t + i * 310), i % 2 === 1),
      ),
    );
  }

  /** The Kogoat wandering a room other than the lair. */
  goatIn(band: Band) {
    const state = this.state;
    if (!kogoatActive(state) || kogoatBuried(state, this.t) || state.kogoat.room !== band.room) return;
    this.goat(band.wallX - digZone(spare(state, band.room)) - 40, band.floorY, 0, true);
  }
}

/** At most this many of a subroom's kobolds are drawn in its alcove. */
const MAX_SUBROOM_SHOWN = 5;

/** Which pose each later room's workers use for now. */
const STATION_POSE: Record<string, KoboldStrip> = {
  kitchen: 'kobold_den_eat',
  nursery: 'kobold_stand',
  archive: 'kobold_sit_wait',
  'training-pit': 'kobold_dig_claws',
  'trading-post': 'kobold_expedition_pack',
  'dwarf-forge': 'kobold_deephole_pick',
  crafter: 'kobold_deephole_pick',
  'scrying-pool': 'kobold_sit_wait',
  'war-camp': 'kobold_stand',
  eyrie: 'kobold_stand',
};

export function buildScene(state: GameState, nowMs: number): Scene {
  const step = stepMs(state.settings.motion);
  const t = Math.floor(nowMs / step) * step;
  const b = new SceneBuilder(state, t, state.settings.motion === 'low');
  const bands = layout(state);
  for (const band of bands) {
    if (!band.open) continue;
    if (refitting(state, band.room)) {
      // being fitted out: its kobolds sit and wait
      b.waiting(band);
      continue;
    }
    // a site room is drawn like the starting room it stands in for, until it has art of its own
    switch (kindOf(band.room)) {
      case 'lair':
        b.lair(band);
        continue;
      case 'den':
        b.den(band);
        break;
      case 'fields':
        b.fields(band);
        break;
      case 'pens':
        b.pens(band);
        break;
      case 'lab':
        b.lab(band);
        break;
      case 'shrine':
        b.shrine(band);
        break;
      case 'grove':
      case 'quarry':
      case 'expedition':
        b.haul(band, kindOf(band.room) as 'grove' | 'quarry' | 'expedition');
        break;
      default:
        b.station(band);
    }
    b.subroom(band);
    b.goatIn(band);
    b.diggers(band);
  }
  return { bands, ops: b.ops, speakers: b.speakers };
}

/** A cheap fingerprint of some draw ops. */
export function opsKey(ops: DrawOp[]): string {
  let s = '';
  for (const o of ops) s += `${o.sprite}${o.anim}${o.frame},${o.x},${o.y}${o.flip ? 'f' : ''}${o.tint ?? ''};`;
  return s;
}

/** A cheap fingerprint of a scene, to skip redraws when nothing moved. */
export function sceneKey(bands: Band[], ops: DrawOp[]): string {
  let s = '';
  for (const b of bands) s += b.key;
  return `${s}|${opsKey(ops)}`;
}

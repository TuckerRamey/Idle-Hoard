// Works out what to draw at a given moment. Pure: no DOM, no canvas.
// The renderer compares the result with the previous one and only redraws
// the canvas when something actually changed.

import { HOARD_SIZE_THRESHOLDS, ROOMS } from '../game/data';
import { look } from '../game/dragon';
import { hoardValue, spare, working } from '../game/economy';
import { kogoatActive, kogoatBuried, pileGems, pilePaces } from '../game/kogoat';
import { namedIn, roomOpen } from '../game/named';
import type { GameState, MotionSetting, NamedKobold } from '../game/state';
import { SCENE_W, SPRITES } from './manifest';

export interface DrawOp {
  sprite: string;
  anim: string;
  frame: number;
  x: number;
  y: number;
  flip?: boolean;
}

/** Silver or gold shows on the pile once it's this share of the hoard's worth. */
const METAL_SHARE = 0.05;
/** Most kobolds of one kind drawn at once, to keep the scene readable and cheap. */
export const MAX_VISIBLE_PER_WORKER = 6;
const HOARD_X = 160; // centre of the hoard
const HOARD_BOTTOM = 137;
const TUNNEL_X = 18;
const LANE_Y = [110, 118, 126];
const CHIEF_Y = 114;
const IDLE_X = 40;
const IDLE_Y = 130;
/** The Chief hauls a little slower than a scavenger: they keep stopping to admire the egg. */
const CHIEF_SPEED = 14;

export function hoardSize(worth: number): number {
  let s = 0;
  HOARD_SIZE_THRESHOLDS.forEach((t, i) => {
    if (worth >= t) s = i;
  });
  return s;
}

/** Kobolds working a room in the scene (diggers are drawn on their own). */
function shownIn(state: GameState, room: string): number {
  return roomOpen(state, room) ? working(state, room) : 0;
}

/** Everyone digging, across every room. */
function diggers(state: GameState): number {
  let n = 0;
  for (const r of ROOMS) if (roomOpen(state, r.id)) n += spare(state, r.id);
  return n;
}

const DIG_SPOT = { x: 222, y: 98, spacing: 5 };

/** How often the scene can change, in ms. Low motion steps once a second. */
export function stepMs(motion: MotionSetting): number {
  return motion === 'low' ? 1000 : 125;
}

/** A named kobold's hat, drawn over them; it bobs with the head on walking frames. */
function hat(look: number, o: DrawOp): DrawOp {
  const bob = o.anim !== 'work' && o.frame % 2 === 1 ? 1 : 0;
  return { sprite: 'hats', anim: 'looks', frame: look, x: o.x, y: o.y + bob, flip: o.flip };
}

function frameAt(sprite: string, anim: string, t: number): number {
  const a = SPRITES[sprite]?.animations[anim];
  if (!a || a.frames <= 1 || a.fps <= 0) return 0;
  return Math.floor((t / 1000) * a.fps) % a.frames;
}

const PILE_X = 238; // centre of the Kogoat's pile, in the far corner

/** The goat pile's frame for its size in paces. */
function pileFrame(paces: number): number {
  return paces < 0.5 ? 0 : paces < 3 ? 1 : paces < 15 ? 2 : 3;
}

/** How tall the goat pile is drawn, so the goat stands on top of it. */
function pileHeight(paces: number): number {
  return paces > 0 ? Math.round(2 + pileFrame(paces) * 2.5) : 0;
}

/** Pile half-width and height for a hoard size, matching the placeholder art. */
function pileShape(size: number) {
  return { rx: 10 + size * 9, ry: 3 + size * 6 };
}

export function buildScene(state: GameState, nowMs: number): DrawOp[] {
  const step = stepMs(state.settings.motion);
  const t = Math.floor(nowMs / step) * step;
  const ops: DrawOp[] = [{ sprite: 'background', anim: 'idle', frame: 0, x: 0, y: 0 }];

  // Station workers stand at the back wall, behind the hoard.
  for (const def of ROOMS) {
    if (def.motion.kind !== 'station' || !def.makes) continue;
    const n = Math.min(shownIn(state, def.id), MAX_VISIBLE_PER_WORKER);
    const fh = SPRITES[def.sprite]?.frameH ?? 12;
    const stars = namedIn(state, def.id);
    for (let i = 0; i < n; i++) {
      const frame = frameAt(def.sprite, 'work', t + i * 370);
      const op: DrawOp = { sprite: def.sprite, anim: 'work', frame, x: def.motion.x + i * def.motion.spacing, y: def.motion.y - fh };
      ops.push(op);
      if (stars[i]) ops.push(hat(stars[i].look, op));
    }
  }
  // diggers chip at the far wall
  const dn = Math.min(diggers(state), MAX_VISIBLE_PER_WORKER);
  for (let i = 0; i < dn; i++) {
    const op: DrawOp = { sprite: 'kobold-digger', anim: 'work', frame: frameAt('kobold-digger', 'work', t + i * 370), x: DIG_SPOT.x + i * DIG_SPOT.spacing, y: DIG_SPOT.y - 12 };
    ops.push(op);
  }

  // Hoard
  // the pile grows with the hoard's worth; silver and gold show once they're a real part of it
  const worth = hoardValue(state);
  const size = hoardSize(worth);
  const hoard = SPRITES.hoard;
  const hx = HOARD_X - hoard.frameW / 2;
  const hy = HOARD_BOTTOM - hoard.frameH;
  ops.push({ sprite: 'hoard', anim: 'sizes', frame: size, x: hx, y: hy });
  if (worth > 0 && (state.res.silver * 10 + state.res.platinum * 1000) / worth >= METAL_SHARE) ops.push({ sprite: 'metals', anim: 'silver', frame: size, x: hx, y: hy });
  if (worth > 0 && (state.res.gold * 100) / worth >= METAL_SHARE) ops.push({ sprite: 'metals', anim: 'gold', frame: size, x: hx, y: hy });
  const { rx, ry } = pileShape(size);
  const pileTop = HOARD_BOTTOM - 1 - ry;

  // The Kogoat's pile in the far corner, and the goat on it while it's in the lair
  const goat = kogoatActive(state);
  const pile = goat ? pilePaces(state) : 0;
  const px = PILE_X - SPRITES['goat-pile'].frameW / 2;
  if (pile > 0) {
    // the richest thing in it shows on top
    const p = state.legacy.kogoat.pile;
    const top = pileGems(state) > 0 ? 'gems' : p.platinum > 0 ? 'platinum' : p.gold > 0 ? 'gold' : p.silver > 0 ? 'silver' : 'copper';
    ops.push({ sprite: 'goat-pile', anim: top, frame: pileFrame(pile), x: px, y: HOARD_BOTTOM + 2 - SPRITES['goat-pile'].frameH });
  }
  if (goat && kogoatBuried(state, nowMs)) {
    ops.push({ sprite: 'kogoat', anim: 'buried', frame: 0, x: PILE_X - 6, y: HOARD_BOTTOM + 2 - 12 - Math.max(0, pileHeight(pile) - 3) });
  } else if (goat && state.kogoat.room === 'lair') {
    // it stares; now and then its pupils begin to vibrate
    const vibrate = t % 9000 > 7000 ? Math.floor(t / 125) % 2 : 0;
    const ev = Math.min(5, state.legacy.kogoat.evolution);
    ops.push({ sprite: 'kogoat', anim: `form${ev}`, frame: vibrate, x: PILE_X - 6, y: HOARD_BOTTOM + 2 - 12 - pileHeight(pile) });
  }

  // Egg or dragon on top of the hoard
  const hatched = state.dragon.hatched;
  const spriteId = hatched ? look(state.dragon.size).sprite : 'egg';
  const sp = SPRITES[spriteId];
  // away raiding: the pile sits unguarded
  if (sp && !(hatched && state.dragon.raid)) {
    let anim: string;
    let frame: number;
    if (!hatched) {
      // the egg sits still, then wobbles for two seconds every eight
      anim = 'wobble';
      const inCycle = t % 8000;
      frame = inCycle < 2000 ? frameAt(spriteId, anim, inCycle) : 0;
    } else {
      // snore for 20 seconds, then count coins for 8
      anim = t % 28000 < 20000 ? 'snore' : 'count';
      frame = frameAt(spriteId, anim, t);
    }
    const sink = !hatched ? 5 : Math.round(sp.frameH * 0.12);
    ops.push({ sprite: spriteId, anim, frame, x: Math.round(HOARD_X - sp.frameW / 2), y: pileTop - sp.frameH + sink });
  }

  // The Chief hauls copper alone while it's still an egg, then stands by the hoard giving orders.
  if (state.chief) {
    const sprite = 'kobold-chief';
    const fw = SPRITES[sprite]?.frameW ?? 12;
    if (!hatched) {
      const from = TUNNEL_X, to = HOARD_X - rx - fw + 4;
      const dist = Math.max(to - from, 1);
      const cycle = ((2 * dist) / CHIEF_SPEED) * 1000;
      const p = (t % cycle) / cycle;
      const outbound = p < 0.5;
      const x = outbound ? from + dist * (p * 2) : to - dist * ((p - 0.5) * 2);
      const anim = outbound ? 'carry' : 'walk';
      ops.push({ sprite, anim, frame: frameAt(sprite, anim, t), x: Math.round(x), y: CHIEF_Y, flip: !outbound });
    } else {
      ops.push({ sprite, anim: 'direct', frame: frameAt(sprite, 'direct', t), x: Math.round(HOARD_X - rx - fw - 6), y: CHIEF_Y });
    }
  }

  // Haulers walk between the tunnel and the hoard.
  for (const def of ROOMS) {
    if (def.motion.kind !== 'haul') continue;
    const n = Math.min(shownIn(state, def.id), MAX_VISIBLE_PER_WORKER);
    if (n === 0) continue;
    const fw = SPRITES[def.sprite]?.frameW ?? 12;
    const from = TUNNEL_X;
    const to = HOARD_X - rx - fw + 4;
    const dist = Math.max(to - from, 1);
    const cycle = ((2 * dist) / def.motion.speed) * 1000;
    const y = LANE_Y[def.motion.lane % LANE_Y.length];
    const stars: NamedKobold[] = namedIn(state, def.id);
    for (let i = 0; i < n; i++) {
      const p = ((t + (cycle * i) / n) % cycle) / cycle;
      const outbound = p < 0.5;
      const x = outbound ? from + dist * (p * 2) : to - dist * ((p - 0.5) * 2);
      const anim = outbound ? 'carry' : 'walk';
      const op: DrawOp = { sprite: def.sprite, anim, frame: frameAt(def.sprite, anim, t + i * 130), x: Math.round(x), y, flip: !outbound };
      ops.push(op);
      if (stars[i]) ops.push(hat(stars[i].look, op));
    }
  }

  // Kobolds with no job stand about near the torch, now and then turning round.
  const idleStars = namedIn(state, 'idle');
  const idle = Math.min(state.idle + idleStars.length, MAX_VISIBLE_PER_WORKER);
  for (let i = 0; i < idle; i++) {
    const flip = Math.floor((t + i * 2300) / 5000) % 2 === 1;
    const op: DrawOp = { sprite: 'kobold-idle', anim: 'walk', frame: 0, x: IDLE_X + i * 8, y: IDLE_Y - (i % 2) * 3, flip };
    ops.push(op);
    if (idleStars[i]) ops.push(hat(idleStars[i].look, op));
  }

  return ops.filter((o) => o.x < SCENE_W);
}

/** A cheap fingerprint of a scene, to skip redraws when nothing moved. */
export function sceneKey(ops: DrawOp[]): string {
  let s = '';
  for (const o of ops) s += `${o.sprite}${o.anim}${o.frame},${o.x},${o.y}${o.flip ? 'f' : ''};`;
  return s;
}

// Light in the Depths (T's pick 2). Every worker in a work room burns lantern
// oil; herders render it from grub fat. Glowmoss lights field workers for free,
// and Darksight needs less. While there's oil in store every room is lit;
// once it runs out, rooms are lit only as far as the oil made an hour covers,
// and work at half plus half the share lit. The sunless sea also floods
// rooms that aren't kept dry by the pumps.

import { cutLight } from './traits';
import { nth } from './dice';
import { roomDef } from './data';
import { bandOf } from './depths';
import { depthOf } from './state';
import { roomFor, slotRooms, working } from './rooms';
import { isDone, mult } from './research';
import type { GameState } from './state';
import { TUNING } from './tuning';

const D = TUNING.depths;

/** Oil burned an hour by the work rooms, after glowmoss and Darksight. */
export function oilNeed(state: GameState): number {
  if (!depthOf(state)) return 0;
  let workers = 0;
  for (const r of slotRooms(state)) workers += working(state, r.id);
  // glowmoss lights field workers and those beside them
  if (isDone(state, 'glowmoss')) workers -= working(state, roomFor(state, 'fields')) * D.glowLights;
  const r = Math.min(3, state.legacy.bloodline.darksight ?? 0);
  const sight = 1 - (r ? nth(D.darksightLight, r - 1) : 0);
  const magma = bandOf(state.legacy.depth) === 3 ? D.magmaOil : 1;
  return Math.max(0, workers) * D.oilPerWorker * cutLight(state, sight) * magma;
}

/** Oil the herders render an hour. */
export function oilMade(state: GameState): number {
  if (!depthOf(state)) return 0;
  return working(state, roomFor(state, 'pens')) * D.oilPerHerder * mult(state, 'oil');
}

/** 0 to 1: how much of the work is lit. */
export function litShare(state: GameState): number {
  if (!depthOf(state) || state.oil > 1e-6) return 1;
  const need = oilNeed(state);
  return need <= 0 ? 1 : Math.min(1, oilMade(state) / need);
}

/** The sunless sea: are the pumps keeping the warren dry? */
export function flooded(state: GameState): boolean {
  return depthOf(state) > 0 && bandOf(state.legacy.depth) === 1 && !!state.rooms.pumps && working(state, 'pumps') < D.pumpers;
}

/** How well a work room works for its light (and, in the sunless sea, for being dry). */
export function lightFactor(state: GameState, id: string): number {
  if (!depthOf(state) || !roomDef(id)?.slot) return 1;
  const lit = D.dark + (1 - D.dark) * litShare(state);
  return lit * (id !== 'pumps' && flooded(state) ? D.flooded : 1);
}

/** Burn and render oil for `hours`. */
export function oilStep(state: GameState, hours: number) {
  if (!depthOf(state) || !(hours > 0)) return;
  state.oil = Math.max(0, Math.min(D.oilCap, state.oil + (oilMade(state) - oilNeed(state)) * hours));
}

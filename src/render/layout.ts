// Where everything sits in the cutaway: the lair on top, then each room as a
// band beneath it, joined by a shaft down the left side. Pure: no DOM.

import { ROOMS } from '../game/data';
import { roomSize } from '../game/economy';
import { roomOpen } from '../game/named';
import type { GameState } from '../game/state';
import { SCENE_W } from './manifest';

/** The shaft down the left side that joins the rooms. Each room's door opens off it. */
export const SHAFT_W = 32;
export const LAIR_H = 232;
export const BAND_H = 88;
/** How thick the floor is drawn, below the line the kobolds stand on. */
export const FLOOR_T = 10;
/** The narrowest a room is drawn, and the widest (the dig face stops at the right edge). */
export const MIN_FLOOR = 240;
export const MAX_FLOOR = SCENE_W - SHAFT_W - 8;
/** The lair is never drawn narrower than this, so the hoard fits. */
export const MIN_LAIR_FLOOR = 340;
/** Floor drawn per doubling of a room's size, past its starting 30 paces. */
const FLOOR_PER_DOUBLING = 48;
const START_PACES = 30;

/** The rooms stacked under the lair, top to bottom. */
export const BAND_ROOMS = ROOMS.filter((r) => r.id !== 'lair').map((r) => r.id);
export const SCENE_H = LAIR_H + BAND_ROOMS.length * BAND_H;

export interface Band {
  room: string;
  open: boolean;
  top: number;
  height: number;
  /** The line kobolds stand on. */
  floorY: number;
  /** Left edge of the floor (the door) and the dig face's left edge. */
  doorX: number;
  wallX: number;
  /** 0 until the room is drawn as wide as it gets; then how big the rubble pile is, 0 to 1. */
  rubble: number;
  /** A fingerprint of everything the cached background depends on. */
  key: string;
}

/** How wide a room's floor is drawn for its size in paces. */
export function floorWidth(paces: number, min = MIN_FLOOR): number {
  const w = min + FLOOR_PER_DOUBLING * Math.log2(1 + Math.max(0, paces) / START_PACES);
  return Math.round(Math.min(MAX_FLOOR, w));
}

/** Past the widest floor, the rubble pile grows with each further doubling. */
function rubbleFor(paces: number, min: number): number {
  const w = min + FLOOR_PER_DOUBLING * Math.log2(1 + Math.max(0, paces) / START_PACES);
  if (w <= MAX_FLOOR) return 0;
  return Math.min(1, (w - MAX_FLOOR) / (FLOOR_PER_DOUBLING * 4));
}

export function layout(state: GameState): Band[] {
  const bands: Band[] = [];
  const add = (room: string, top: number, height: number, min: number) => {
    const open = room === 'lair' || roomOpen(state, room);
    const paces = roomSize(state, room);
    const w = open ? floorWidth(paces, min) : 0;
    const rubble = open ? Math.round(rubbleFor(paces, min) * 8) / 8 : 0;
    bands.push({
      room, open, top, height,
      floorY: top + height - FLOOR_T,
      doorX: SHAFT_W,
      wallX: SHAFT_W + w,
      rubble,
      key: `${room}${open ? 1 : 0}w${w}r${rubble}`,
    });
  };
  add('lair', 0, LAIR_H, MIN_LAIR_FLOOR);
  BAND_ROOMS.forEach((room, i) => add(room, LAIR_H + i * BAND_H, BAND_H, MIN_FLOOR));
  return bands;
}

// Where everything sits in the cutaway: the lair on top, then each room as a
// band beneath it, joined by a shaft down the left side. Pure: no DOM.

import { roomSize, slotRooms, subroomIn } from '../game/rooms';
import { bandOf } from '../game/depths';
import { depthOf } from '../game/state';
import { litShare } from '../game/light';
import { roomOpen } from '../game/named';
import type { GameState } from '../game/state';
import { SCENE_W } from './manifest';

/** The shaft down the left side that joins the rooms. Each room's door opens off it. */
export const SHAFT_W = 32;
export const LAIR_H = 232;
export const BAND_H = 88;
/** Bands that need more headroom: the mushroom field's tree is 114 px tall. */
const TALL_BANDS: Record<string, number> = { grove: 136 };
export const bandHeight = (room: string) => TALL_BANDS[room] ?? BAND_H;
/** How thick the floor is drawn, below the line the kobolds stand on. */
export const FLOOR_T = 10;
/** The narrowest a room is drawn, and the widest (the dig face stops at the right edge). */
export const MIN_FLOOR = 240;
export const MAX_FLOOR = SCENE_W - SHAFT_W - 8;
/** The lair is never drawn narrower than this, so the biggest hoard shown (230 px) fits beside the Kogoat's pile and the diggers. */
export const MIN_LAIR_FLOOR = 420;
/** Floor drawn per doubling of a room's size, past its starting 30 paces. */
const FLOOR_PER_DOUBLING = 48;
const START_PACES = 30;

/**
 * The rooms stacked under the lair, top to bottom: the den, the warren's work
 * rooms (plan 2b: only the ones it holds), then the lab and the shaman
 * circle, and the workshop once it's open.
 */
export function bandRooms(state: GameState): string[] {
  return ['den', ...slotRooms(state).map((r) => r.id), 'lab', 'shrine', ...(roomOpen(state, 'crafter') ? ['crafter'] : [])];
}

/** How tall the scene is for these bands. It changes only when a room is added, opened or swapped. */
export function sceneHeight(bands: Band[]): number {
  const last = bands[bands.length - 1];
  return last ? last.top + last.height : LAIR_H;
}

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
  /** A fingerprint of everything the cached background depends on. */
  key: string;
  /** The subroom it holds, named on the wall by its alcove. */
  sub?: string;
  /** In the Depths: the band (0 to 3) and how much of the work is lit, to a quarter. Baked into the cached background. */
  look?: { band: number; lit: number };
}

/** How wide a room's floor is drawn for its size in paces. */
export function floorWidth(paces: number, min = MIN_FLOOR): number {
  const w = min + FLOOR_PER_DOUBLING * Math.log2(1 + Math.max(0, paces) / START_PACES);
  return Math.round(Math.min(MAX_FLOOR, w));
}

export function layout(state: GameState): Band[] {
  const bands: Band[] = [];
  // the Depths: a darker palette and lantern glow, painted once per band and lit level
  const look = depthOf(state) ? { band: bandOf(state.legacy.depth), lit: Math.round(litShare(state) * 4) / 4 } : undefined;
  const lookKey = look ? `d${look.band}l${look.lit}` : '';
  const add = (room: string, top: number, height: number, min: number) => {
    const open = room === 'lair' || roomOpen(state, room);
    const sub = open ? subroomIn(state, room)?.id : undefined;
    const paces = roomSize(state, room);
    const w = open ? floorWidth(paces, min) : 0;
    bands.push({
      room,
      open,
      top,
      height,
      floorY: top + height - FLOOR_T,
      doorX: SHAFT_W,
      wallX: SHAFT_W + w,
      key: `${room}${open ? 1 : 0}w${w}${lookKey}${sub ? `+${sub}` : ''}`,
      ...(look ? { look } : {}),
      ...(sub ? { sub } : {}),
    });
  };
  add('lair', 0, LAIR_H, MIN_LAIR_FLOOR);
  let top = LAIR_H;
  for (const room of bandRooms(state)) {
    add(room, top, bandHeight(room), MIN_FLOOR);
    top += bandHeight(room);
  }
  return bands;
}

// Placeholder room backgrounds: rock, the room's hollow, its floor, the door
// off the shaft, and the dig face (with a rubble pile once the room is as wide
// as it's drawn). Each band is painted once into its own small canvas and only
// repainted when its layout key changes, so a normal frame just stamps it.
// Swap this for tiles and props when the room art arrives.

import { roomDef } from '../game/data';
import { type Band, FLOOR_T, SHAFT_W } from './layout';
import { SCENE_W } from './manifest';

const C = {
  rock: '#1d1622',
  rockDot: '#2a2131',
  hollow: '#2c2234',
  hollowLair: '#33263a',
  floor: '#4a3a3f',
  floorTop: '#6b5650',
  shaft: '#120d17',
  face: '#3d3044',
  faceCrack: '#55445c',
  rubble: '#5c4c57',
  label: '#8f7f99',
};

/** Same speckles every time for the same spot. */
function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function paintBand(ctx: CanvasRenderingContext2D, b: Band) {
  const h = b.height;
  ctx.fillStyle = C.rock;
  ctx.fillRect(0, 0, SCENE_W, h);
  ctx.fillStyle = C.rockDot;
  for (let y = 0; y < h; y += 4) for (let x = 0; x < SCENE_W; x += 4) if (hash(x, y + b.top) < 0.12) ctx.fillRect(x, y, 2, 2);
  // the shaft down the left
  ctx.fillStyle = C.shaft;
  ctx.fillRect(4, 0, SHAFT_W - 8, h);
  if (!b.open) return;

  const floorY = b.floorY - b.top;
  const ceil = b.room === 'lair' ? 8 : 6;
  // the hollow, with a rough ceiling
  ctx.fillStyle = b.room === 'lair' ? C.hollowLair : C.hollow;
  ctx.fillRect(b.doorX - 4, ceil, b.wallX - b.doorX + 4, floorY - ceil);
  ctx.fillStyle = C.rock;
  for (let x = b.doorX; x < b.wallX; x += 4) {
    const d = Math.floor(hash(x, b.top) * 4);
    ctx.fillRect(x, ceil, 4, d);
  }
  // floor
  ctx.fillStyle = C.floor;
  ctx.fillRect(0, floorY, b.wallX, FLOOR_T);
  ctx.fillStyle = C.floorTop;
  ctx.fillRect(0, floorY, b.wallX, 2);
  // dig face: a jagged rock edge with cracks
  ctx.fillStyle = C.face;
  for (let y = ceil; y < floorY; y += 4) {
    const jag = Math.floor(hash(y, b.wallX) * 6);
    ctx.fillRect(b.wallX - jag, y, jag + 6, 4);
  }
  ctx.fillStyle = C.faceCrack;
  for (let y = ceil + 6; y < floorY - 4; y += 11) ctx.fillRect(b.wallX + 2 + Math.floor(hash(b.wallX, y) * 4), y, 1, 5);
  // rubble behind the diggers once the room is as wide as it's drawn
  if (b.rubble > 0) {
    const rh = Math.round(4 + b.rubble * 16);
    const rw = rh * 3;
    ctx.fillStyle = C.rubble;
    for (let i = 0; i < rh; i += 2) {
      const w = Math.round(rw * (1 - i / rh));
      ctx.fillRect(b.wallX - 120 - w / 2, floorY - i - 2, w, 2);
    }
  }
  // name, until there are props to tell rooms apart
  const name = roomDef(b.room)?.name ?? b.room;
  ctx.fillStyle = C.label;
  ctx.font = '8px monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(name, b.doorX + 4, ceil + 4);
}

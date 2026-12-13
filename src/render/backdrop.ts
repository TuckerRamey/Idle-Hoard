// Room backgrounds from the tiles: solid rock outside, the dark rock wall
// behind each room's hollow, the floor, the tunnel door on the left, the dig
// face on the right, and timber posts along the dug floor. Each band is
// painted once into its own small canvas and only repainted when its layout
// changes, so a normal frame just stamps it.

import { nth } from '../game/dice';
import { roomDef } from '../game/data';
import { type Band, FLOOR_T } from './layout';
import { SCENE_W, TILE } from './manifest';

export type TileName = 'rockSolid' | 'rockWall' | 'floor' | 'digFace' | 'door' | 'post';
export type Tiles = Record<TileName, CanvasImageSource>;

/** Timber posts shore up the dug floor this far apart, kept clear of the door and the dig face. */
const POST_EVERY = 96;
const CEIL = 6;

/** Fill a rectangle with a tile, lined up to the scene so neighbouring bands join seamlessly. */
function tileRect(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, w: number, h: number, sceneTop: number) {
  if (w <= 0 || h <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const y0 = y - ((((y + sceneTop) % TILE) + TILE) % TILE);
  for (let ty = y0; ty < y + h; ty += TILE) for (let tx = x - (x % TILE); tx < x + w; tx += TILE) ctx.drawImage(img, tx, ty);
  ctx.restore();
}

export function paintBand(ctx: CanvasRenderingContext2D, b: Band, tiles: Tiles) {
  const h = b.height;
  ctx.imageSmoothingEnabled = false;
  tileRect(ctx, tiles.rockSolid, 0, 0, SCENE_W, h, b.top);
  if (!b.open) {
    if (b.look) deepLook(ctx, b, h);
    return;
  }

  const floorY = b.floorY - b.top;
  // the hollow: the dark back wall, with a shadow along the ceiling
  tileRect(ctx, tiles.rockWall, 0, CEIL, b.wallX + 12, floorY - CEIL, b.top);
  ctx.fillStyle = 'rgba(20, 8, 10, 0.55)';
  ctx.fillRect(0, CEIL, b.wallX, 2);
  // the door off the tunnel
  ctx.drawImage(tiles.door, 0, floorY - TILE);
  // timber posts along the dug floor
  for (let x = b.doorX + POST_EVERY; x < b.wallX - 170; x += POST_EVERY) ctx.drawImage(tiles.post, x, floorY - 60);
  // the dig face, from the ceiling down to the floor
  for (let y = floorY - TILE; y > CEIL - TILE; y -= TILE) ctx.drawImage(tiles.digFace, b.wallX - 2, y);
  tileRect(ctx, tiles.rockSolid, b.wallX + TILE - 2, 0, SCENE_W, h, b.top);
  // the floor: the tile's top edge is the line kobolds stand on
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, floorY - 2, b.wallX + 4, FLOOR_T + 2);
  ctx.clip();
  for (let x = 0; x < b.wallX + 4; x += TILE) ctx.drawImage(tiles.floor, x, floorY - 2);
  ctx.restore();
  // the Depths' palette and lamps, under the name so it stays readable
  if (b.look) deepLook(ctx, b, floorY);
  // the room's name, small, by the door
  const name = roomDef(b.room)?.name ?? b.room;
  ctx.fillStyle = 'rgba(233, 225, 212, 0.55)';
  ctx.font = '8px monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(name, 68, CEIL + 4);
  // its subroom's name, over the alcove at the far end
  if (b.sub) {
    const sub = roomDef(b.sub)?.name ?? b.sub;
    ctx.fillStyle = 'rgba(143, 214, 204, 0.7)';
    ctx.textAlign = 'right';
    ctx.fillText(sub, b.wallX - 30, CEIL + 4);
    ctx.textAlign = 'left';
  }
}

/** Each band of the Depths: the rock's tint, and the lamps' colour (glowmoss green, cold sea-light, old brass, magma). */
const DEEP: { tint: string; glow: string }[] = [
  { tint: '#6f8a78', glow: '120, 255, 160' },
  { tint: '#5f7396', glow: '150, 200, 255' },
  { tint: '#857563', glow: '255, 205, 120' },
  { tint: '#9a6250', glow: '255, 120, 50' },
];

/**
 * The Depths' look, painted over the band once (it's cached with the rest):
 * the band's tint, darker the less of the work is lit, drips of rock off the
 * ceiling, and a pool of lantern light at the door and by each post.
 */
function deepLook(ctx: CanvasRenderingContext2D, b: Band, floorY: number) {
  const look = b.look!;
  const d = DEEP[look.band] ?? nth(DEEP, 0);
  const w = SCENE_W;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = d.tint;
  ctx.fillRect(0, 0, w, b.height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = `rgba(4, 3, 10, ${0.2 + 0.35 * (1 - look.lit)})`;
  ctx.fillRect(0, 0, w, b.height);
  if (b.open) {
    // drips of rock off the ceiling
    ctx.fillStyle = 'rgba(10, 8, 14, 0.7)';
    for (let x = 50; x < b.wallX - 10; x += 37 + ((x * 7) % 23)) {
      const len = 4 + ((x * 13) % 9);
      ctx.beginPath();
      ctx.moveTo(x - 3, CEIL);
      ctx.lineTo(x + 3, CEIL);
      ctx.lineTo(x, CEIL + len);
      ctx.fill();
    }
    // lantern light: brighter the more of the work is lit
    ctx.globalCompositeOperation = 'lighter';
    const lamp = (x: number, y: number, r: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${d.glow}, ${0.12 + 0.18 * look.lit})`);
      g.addColorStop(1, `rgba(${d.glow}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    lamp(b.doorX + 24, floorY - 30, 60);
    for (let x = b.doorX + POST_EVERY; x < b.wallX - 170; x += POST_EVERY) lamp(x + 6, floorY - 50, 48);
  }
  ctx.restore();
}

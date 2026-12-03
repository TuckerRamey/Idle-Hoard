// Room backgrounds from the tiles: solid rock outside, the dark rock wall
// behind each room's hollow, the floor, the tunnel door on the left, the dig
// face on the right, and timber posts along the dug floor. Each band is
// painted once into its own small canvas and only repainted when its layout
// changes, so a normal frame just stamps it.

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
  if (!b.open) return;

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
  // the room's name, small, by the door
  const name = roomDef(b.room)?.name ?? b.room;
  ctx.fillStyle = 'rgba(233, 225, 212, 0.55)';
  ctx.font = '8px monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(name, 68, CEIL + 4);
}

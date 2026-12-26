// Sprite manifest. The art lives in src/assets/art/, one folder per kind
// (kobold, looks, creatures, kogoat, hoard, props, tiles, noises), each
// animated strip with a JSON next to it giving its frames, timings and
// head and hand points. Strips are read from those JSON files, so new
// art drops in by replacing the PNG and its JSON. See "Swapping in your own
// art" in the README.
//
// The scene is drawn at the kobold art's own resolution: a 64x64 kobold
// frame is 64x64 scene pixels. Only the dragon and egg are still the older,
// smaller art, drawn 2x until the dragon is made.

import { must } from '../game/dice';
import hoardInfo from '../assets/art/hoard/hoard.json';
import namedHats from '../assets/art/looks/named_hats.json';
import chiefHat from '../assets/art/looks/chief_tophat.json';
import bubbles from '../assets/art/noises/noise_bubbles.json';

export type Point = [number, number];

export interface AnimationDef {
  /** Row in the sheet (0 = top). */
  row: number;
  frames: number;
  /** Frames per second at normal motion, when there are no per-frame durations. Keep these low; this is a side-screen game. */
  fps: number;
  /** How long each frame shows, in ms. Takes the place of fps when given. */
  durations?: number[];
  /** False for one-shots: they hold the last frame. */
  loop?: boolean;
  /** The top of the skull, per frame, facing right: hats and speech bubbles go here. */
  heads?: Point[];
  /** The held item or near hand, per frame (null when not holding anything). */
  hands?: (Point | null)[];
  /** Walking strips: how far the kobold moves on each frame change. */
  move?: number;
}

export interface SpriteDef {
  src: string;
  frameW: number;
  frameH: number;
  animations: Record<string, AnimationDef>;
  /** Whole-number upscale, for older art drawn smaller than the scene. Default 1. */
  scale?: number;
  /** Lowest row of the feet (or the pile's bottom) in a frame; the ground is the row below. Default frameH - 1. */
  feet?: number;
  /** Bubble sprites: the tail tip, in frame pixels. */
  anchor?: Point;
}

// Vite turns each into a URL at build time (or a data URI in the single-file build).
const PNG = import.meta.glob<string>('../assets/art/**/*.png', { eager: true, query: '?url', import: 'default' });
const STRIPS = import.meta.glob<StripJson>('../assets/art/{kobold,creatures,kogoat,props}/*.json', { eager: true, import: 'default' });
const art = (file: string) => PNG[`../assets/art/${file}`] ?? `missing:${file}`;

interface StripJson {
  file: string;
  frame_width?: number;
  frame_height?: number;
  frame_size?: [number, number];
  size?: [number, number];
  frames?: number;
  loop?: boolean;
  durations_ms?: number[];
  head_points?: Point[];
  hand_points?: (Point | null)[];
  move_px_per_frame?: number;
  bottom_row?: number;
  feet_bottom_row?: number;
  ground_row?: number;
  arm_layer_file?: string;
  still?: string;
  [k: string]: unknown;
}

function json(path: string): StripJson {
  const j = STRIPS[`../assets/art/${path}`];
  if (!j) throw new Error(`Missing art notes: ${path}`);
  return j;
}

/** A strip (or single image) described by its JSON. */
function fromJson(dir: string, name: string, file?: string): SpriteDef {
  const j = json(`${dir}/${name}.json`);
  // some sheets use `size` for a word (the Kogoat's piles: "large"), so only a pair counts as a size
  const size = Array.isArray(j.size) ? j.size : undefined;
  const [w, h] = j.frame_size ?? size ?? [j.frame_width ?? 64, j.frame_height ?? j.frame_width ?? 64];
  const frames = j.frames ?? 1;
  return {
    src: art(`${dir}/${file ?? j.file}`),
    frameW: w,
    frameH: h,
    feet: j.feet_bottom_row ?? j.bottom_row ?? j.ground_row ?? (w === 64 && h === 64 ? 59 : h - 1),
    animations: {
      main: {
        row: 0,
        frames,
        fps: 0,
        durations: frames > 1 ? j.durations_ms : undefined,
        loop: j.loop,
        heads: j.head_points,
        hands: j.hand_points,
        move: j.move_px_per_frame,
      },
    },
  };
}

/** A single picture with no JSON of its own. */
function still(file: string, w: number, h: number, feet = h - 1): SpriteDef {
  return { src: art(file), frameW: w, frameH: h, feet, animations: { main: { row: 0, frames: 1, fps: 0 } } };
}

// ---------- kobolds ----------
const KOBOLD_STRIPS = [
  'kobold_stand',
  'kobold_walk',
  'kobold_walk_carry_front',
  'kobold_walk_carry_basket',
  'kobold_sit_wait',
  'kobold_dig_claws',
  'kobold_den_sleep',
  'kobold_den_eat',
  'kobold_moss_pluck',
  'kobold_pens_toss_greens',
  'kobold_grub_pat',
  'kobold_mushroom_chop',
  'kobold_deephole_pick',
  'kobold_prop_ceiling',
  'kobold_expedition_pack',
  'kobold_expedition_return',
  'kobold_lab_pour',
  'kobold_lab_explosion',
  'chief_point_orders',
  'chief_pickup_copper',
  'chief_pat_dragon',
  'shaman_chant_with_staff',
  'shaman_scream_with_staff',
] as const;
export type KoboldStrip = (typeof KOBOLD_STRIPS)[number];

function kobolds(): Record<string, SpriteDef> {
  const out: Record<string, SpriteDef> = {};
  for (const id of KOBOLD_STRIPS) {
    out[id] = fromJson('kobold', id);
    // carry strips come in layers: the body, then the load, then the near arm over it
    const arm = json(`kobold/${id}.json`).arm_layer_file;
    if (arm) out[`${id}_arm`] = { ...out[id], src: art(`kobold/${arm}`) };
  }
  return out;
}

/** Where the dig strip's claws meet the wall, where the pat lands, and where the pick strikes. */
export const DIG_WALL_X = json('kobold/kobold_dig_claws.json').wall_left_edge_x as number;
export const PAT_CONTACT = json('kobold/chief_pat_dragon.json').contact_point_px as Point;
export const GRUB_OFFSET = json('kobold/kobold_grub_pat.json').grub_offset as Point;

// ---------- hats ----------
export interface HatDef {
  sprite: string;
  offset: Point;
  w: number;
  h: number;
}
/** Hat sizes, which the art notes don't give. */
const HAT_SIZE: Record<string, Point> = {
  'chief_tophat.png': [16, 15],
  'hat_miner.png': [14, 15],
  'hat_pot.png': [16, 9],
  'hat_mushroom.png': [18, 9],
  'hat_bones.png': [14, 8],
  'hat_knit.png': [14, 10],
  'hat_wizard.png': [17, 12],
};
/** The six named-kobold looks, in the game's look order (0 to 5). */
export const HAT_ORDER = ['miner', 'pot', 'mushroom', 'bones', 'knit', 'wizard'] as const;
function hat(file: string, offset: number[]): HatDef {
  const [w, h] = must(HAT_SIZE[file], `the size of ${file}`);
  return { sprite: `hat-${file.replace('.png', '')}`, offset: offset as Point, w, h };
}
export const CHIEF_HAT = hat(chiefHat.file, chiefHat.offset_from_head_point);
export const NAMED_HATS: HatDef[] = HAT_ORDER.map((k) => hat(namedHats.hats[k].file, namedHats.hats[k].offset_from_head_point));
function hatSprites(): Record<string, SpriteDef> {
  const out: Record<string, SpriteDef> = {};
  for (const h of [CHIEF_HAT, ...NAMED_HATS]) out[h.sprite] = still(`looks/${h.sprite.slice(4)}.png`, h.w, h.h);
  return out;
}

// ---------- carried loads ----------
export const LOADS = {
  sack: { sprite: 'load_sack', w: 19, h: 15 },
  basket: { sprite: 'load_rubble_basket', w: 24, h: 20 },
};

// ---------- the Kogoat ----------
export const GOAT_FORMS = ['basic', 'copper', 'silver', 'gold', 'platinum', 'gem'] as const;
/** Each form buried in the next metal up (the last form isn't buried again). */
export const GOAT_BURIED = [
  'kogoat_basic_buried_in_copper',
  'kogoat_copper_buried_in_silver',
  'kogoat_silver_buried_in_gold',
  'kogoat_gold_buried_in_platinum',
  'kogoat_platinum_buried_in_gems',
];
export const PILE_MATERIALS = ['copper', 'silver', 'gold', 'platinum', 'gems'] as const;
export const PILE_SIZES = ['small', 'medium', 'large', 'huge'] as const;
/** How high the goat stands on each pile size (the pile's visible height, less a little sink). */
export const PILE_LIFT = [6, 12, 19, 28];
function goatSprites(): Record<string, SpriteDef> {
  const out: Record<string, SpriteDef> = {};
  for (const f of GOAT_FORMS) {
    const v = fromJson('kogoat', `kogoat_${f}_vibrate`);
    out[`kogoat_${f}`] = { ...v, src: art(`kogoat/kogoat_${f}.png`), animations: { main: { row: 0, frames: 1, fps: 0 } } };
    out[`kogoat_${f}_vibrate`] = v;
  }
  for (const b of GOAT_BURIED) out[b] = fromJson('kogoat', b);
  for (const m of PILE_MATERIALS) for (const s of PILE_SIZES) out[`pile_${m}_${s}`] = fromJson('kogoat', `pile_${m}_${s}`);
  // the Kogoat of Ages' pile: Cesrium, sky blue with a slow violet shimmer
  for (const s of PILE_SIZES) out[`pile_cesrium_${s}`] = fromJson('kogoat', `pile_cesrium_${s}`);
  return out;
}

// ---------- the hoard ----------
/** The scene shows the hoard up to this size (s5): the s6 pile is too wide for the lair. */
export const HOARD_SIZES = ['s1', 's2', 's3', 's4', 's5'] as const;
export type HoardSize = (typeof HOARD_SIZES)[number];
export const HOARD = hoardInfo.sizes;
export const HOARD_LAYERS = hoardInfo.layer_order as (typeof PILE_MATERIALS)[number][];
function hoardSprites(): Record<string, SpriteDef> {
  const out: Record<string, SpriteDef> = {};
  for (const s of HOARD_SIZES) {
    const { frame, bottom_row } = HOARD[s];
    const one = (file: string) => still(file, frame, frame, bottom_row);
    for (const m of ['copper', 'silver', 'gold', 'platinum']) out[`hoard_${s}_base_${m}`] = one(`hoard/base/hoard_${s}_base_${m}.png`);
    for (const m of HOARD_LAYERS)
      for (let l = 1; l <= hoardInfo.levels; l++) out[`hoard_${s}_${m}_${l}`] = one(`hoard/layers/hoard_${s}_${m}_${l}.png`);
    for (let k = 1; k <= 3; k++) {
      out[`hoard_${s}_sparkle_${k}`] = {
        src: art(`hoard/sparkle/hoard_${s}_sparkle_${k}.png`),
        frameW: frame,
        frameH: frame,
        feet: bottom_row,
        animations: {
          main: { row: 0, frames: hoardInfo.sparkle_durations_ms.length, fps: 0, durations: hoardInfo.sparkle_durations_ms, loop: true },
        },
      };
    }
  }
  return out;
}

// ---------- props, creatures, tiles ----------
export const SHRINE_GLOW_AT = json('props/shrine_glow_copper.json').offset_in_shrine as Point;
export const BENCH_OFFSET = 31; // the bench goes this far right of the pouring kobold's frame
export const QUARRY_HOLE_OFFSET = 25; // the hole goes this far right of the picking kobold's frame
export const TREE_STEM_X = json('creatures/mushroom_tree_standing.json').stem_centre_x as number;
export const CHOP_POINT = json('kobold/kobold_mushroom_chop.json').impact_point_px as Point;
function propSprites(): Record<string, SpriteDef> {
  const out: Record<string, SpriteDef> = {
    grub_wiggle: fromJson('creatures', 'grub_wiggle'),
    mushroom_tree_standing: fromJson('creatures', 'mushroom_tree_standing'),
    mushroom_tree_felled: fromJson('creatures', 'mushroom_tree_felled', 'mushroom_tree_felled.png'),
    timber_post: still('kobold/timber_post.png', 64, 64, 59),
    load_sack: still('kobold/load_sack.png', LOADS.sack.w, LOADS.sack.h),
    load_rubble_basket: still('kobold/load_rubble_basket.png', LOADS.basket.w, LOADS.basket.h),
    rubble_pile: still('tiles/rubble_pile.png', 64, 64, 59),
  };
  for (const p of ['bed_den', 'lab_bench', 'moss_patch', 'pen_fence', 'quarry_hole', 'shrine_circle']) out[p] = fromJson('props', p);
  for (const m of ['copper', 'silver', 'gold', 'platinum']) out[`shrine_glow_${m}`] = fromJson('props', `shrine_glow_${m}`);
  return out;
}
/** Tile pictures for the room backgrounds (see backdrop.ts). */
export const TILES = {
  rockSolid: art('tiles/tile_rock_solid.png'),
  rockWall: art('tiles/tile_rock_wall.png'),
  floor: art('tiles/tile_floor.png'),
  digFace: art('tiles/tile_dig_face.png'),
  door: art('tiles/tile_tunnel_door.png'),
  post: art('kobold/timber_post.png'),
};
export const TILE = 64;

// ---------- speech bubbles ----------
export const NOISES = ['weh', 'yip', 'kzzt', 'note', 'mlem'] as const;
export type Noise = (typeof NOISES)[number];
function bubbleSprites(): Record<string, SpriteDef> {
  const out: Record<string, SpriteDef> = {};
  for (const [key, b] of Object.entries(bubbles.bubbles)) {
    // weh_tail_left -> bubble-weh-l (and bubble-weh-l-still for the static frame)
    const [noise, , side = ''] = key.split('_');
    const id = `bubble-${noise}-${side.charAt(0)}`;
    const anchor = b.anchor_px as Point;
    out[id] = {
      src: art(`noises/${b.file}`),
      frameW: b.frame_width,
      frameH: b.frame_height,
      anchor,
      animations: { pop: { row: 0, frames: b.frames, fps: 0, durations: b.durations_ms, loop: false } },
    };
    out[`${id}-still`] = {
      src: art(`noises/${b.static}`),
      frameW: b.frame_width,
      frameH: b.frame_height,
      anchor,
      animations: { pop: { row: 0, frames: 1, fps: 0 } },
    };
  }
  return out;
}

// ---------- the dragon: older art, drawn 2x until it's made ----------
const DRAGON_ANIMS = {
  snore: { row: 0, frames: 4, fps: 1.5 },
  count: { row: 1, frames: 4, fps: 3 },
};

export const SPRITES: Record<string, SpriteDef> = {
  egg: { src: art('egg.png'), frameW: 16, frameH: 20, scale: 2, animations: { wobble: { row: 0, frames: 4, fps: 2 } } },
  wyrmling: { src: art('wyrmling.png'), frameW: 32, frameH: 24, scale: 2, animations: DRAGON_ANIMS },
  'young-dragon': { src: art('young-dragon.png'), frameW: 48, frameH: 36, scale: 2, animations: DRAGON_ANIMS },
  'adult-dragon': { src: art('adult-dragon.png'), frameW: 64, frameH: 48, scale: 2, animations: DRAGON_ANIMS },
  'elder-dragon': { src: art('elder-dragon.png'), frameW: 72, frameH: 54, scale: 2, animations: DRAGON_ANIMS },
  'ancient-dragon': { src: art('ancient-dragon.png'), frameW: 80, frameH: 60, scale: 2, animations: DRAGON_ANIMS },
  ...kobolds(),
  ...hatSprites(),
  ...goatSprites(),
  ...hoardSprites(),
  ...propSprites(),
  ...bubbleSprites(),
};

/** One sprite frame's size in scene pixels. */
export function drawnSize(sprite: string): { w: number; h: number } {
  const d = SPRITES[sprite];
  const k = d?.scale ?? 1;
  return { w: (d?.frameW ?? 0) * k, h: (d?.frameH ?? 0) * k };
}

/** The scene's width; its height comes from the room layout (see layout.ts). */
export const SCENE_W = 480;

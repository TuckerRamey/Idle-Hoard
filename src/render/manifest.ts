// Sprite sheet manifest. To swap in real art, see "Swapping in your own art"
// in the README. In short: drop the PNG (and its JSON, for the new 64x64
// kobold strips) into src/assets/art/ and point the matching ART line below at it.
//
// A sheet is a grid: each animation is one row, frames go left to right.
// The scene is drawn at the new kobold art's own resolution (a 64x64 kobold
// frame is 64x64 scene pixels). Older, smaller art is drawn at a whole-number
// `scale` as a stand-in until its new version arrives.

import jobs from '../assets/art/kobold/kobold_jobs.json';
import bubbles from '../assets/art/noises/noise_bubbles.json';

export interface AnimationDef {
  /** Row in the sheet (0 = top). */
  row: number;
  frames: number;
  /** Frames per second at normal motion, when there are no per-frame durations. Keep these low; this is a side-screen game. */
  fps: number;
  /** How long each frame shows, in ms. Takes the place of fps when given. */
  durations?: number[];
  /** False for one-shots: they stop on the last frame. */
  loop?: boolean;
  /** The head point in this animation's frames, when it differs from the sprite's. */
  head?: [number, number];
}

export interface SpriteDef {
  src: string;
  frameW: number;
  frameH: number;
  animations: Record<string, AnimationDef>;
  /** Whole-number upscale, for stand-in art drawn smaller than the scene. Default 1. */
  scale?: number;
  /** Lowest row of the feet in a frame (the ground is the row below). Default frameH - 1. */
  feet?: number;
  /** Where hats sit and speech bubbles point, in frame pixels, facing right. */
  head?: [number, number];
  /** Bubble sprites: the tail tip, in frame pixels. */
  anchor?: [number, number];
}

// Vite turns each into a hashed URL at build time (or a data URI in the single-file build).
const ART_URLS = import.meta.glob<string>('../assets/art/**/*.png', { eager: true, query: '?url', import: 'default' });
const art = (file: string) => ART_URLS[`../assets/art/${file}`] ?? `missing:${file}`;

// ---------- old 12x12 art, drawn 4x as stand-ins ----------
const OLD = 4;
const OLD_HEAD: [number, number] = [7, 2];
const KOBOLD_ANIMS = {
  walk: { row: 0, frames: 4, fps: 6 },
  carry: { row: 1, frames: 4, fps: 6 },
  work: { row: 2, frames: 4, fps: 4 },
};
const DRAGON_ANIMS = {
  snore: { row: 0, frames: 4, fps: 1.5 },
  count: { row: 1, frames: 4, fps: 3 },
};
const oldKobold = (file: string, animations: Record<string, AnimationDef> = KOBOLD_ANIMS): SpriteDef => ({
  src: art(file), frameW: 12, frameH: 12, scale: OLD, feet: 11, head: OLD_HEAD, animations,
});

// ---------- new 64x64 kobold strips, read from their JSON ----------
/** The point bubbles point at and hats sit on, per the art notes: just above the head. */
const NEW_HEAD: [number, number] = [44, 20];
type JobId = keyof typeof jobs.animations;
function strip(id: JobId): SpriteDef {
  const a = jobs.animations[id];
  return {
    src: art(`kobold/${a.file}`),
    frameW: jobs.frame_width,
    frameH: jobs.frame_height,
    feet: jobs.feet_bottom_row,
    head: NEW_HEAD,
    animations: { main: { row: 0, frames: a.frames, fps: 0, durations: a.durations_ms, loop: a.loop } },
  };
}

/** Where on the dig strip the wall's left edge goes, and where the pat lands. */
export const DIG_WALL_X = jobs.animations.dig_claws.wall_left_edge_x;
export const PAT_CONTACT = jobs.animations.pat.contact_point_px as [number, number];

// ---------- speech bubbles ----------
export const NOISES = ['weh', 'yip', 'kzzt', 'note'] as const;
export type Noise = (typeof NOISES)[number];
function bubbleSprites(): Record<string, SpriteDef> {
  const out: Record<string, SpriteDef> = {};
  for (const [key, b] of Object.entries(bubbles.bubbles)) {
    // weh_tail_left -> bubble-weh-l (and bubble-weh-l-still for the static frame)
    const [noise, , side] = key.split('_');
    const id = `bubble-${noise}-${side[0]}`;
    const anchor = b.anchor_px as [number, number];
    out[id] = { src: art(`noises/${b.file}`), frameW: b.frame_width, frameH: b.frame_height, anchor, animations: { pop: { row: 0, frames: b.frames, fps: 0, durations: b.durations_ms, loop: false } } };
    out[`${id}-still`] = { src: art(`noises/${b.static}`), frameW: b.frame_width, frameH: b.frame_height, anchor, animations: { pop: { row: 0, frames: 1, fps: 0 } } };
  }
  return out;
}

export const SPRITES: Record<string, SpriteDef> = {
  hoard: {
    src: art('hoard.png'),
    frameW: 112,
    frameH: 40,
    scale: 2,
    // Not animated: the frame is picked by hoard size (see HOARD_SIZE_THRESHOLDS).
    animations: { sizes: { row: 0, frames: 6, fps: 0 } },
  },
  metals: {
    src: art('metals.png'),
    frameW: 112,
    frameH: 40,
    scale: 2,
    // Silver and gold coins drawn over the pile, the same frame as the hoard's size.
    animations: { silver: { row: 0, frames: 6, fps: 0 }, gold: { row: 1, frames: 6, fps: 0 } },
  },
  egg: { src: art('egg.png'), frameW: 16, frameH: 20, scale: 2, animations: { wobble: { row: 0, frames: 4, fps: 2 } } },
  wyrmling: { src: art('wyrmling.png'), frameW: 32, frameH: 24, scale: 2, animations: DRAGON_ANIMS },
  'young-dragon': { src: art('young-dragon.png'), frameW: 48, frameH: 36, scale: 2, animations: DRAGON_ANIMS },
  'adult-dragon': { src: art('adult-dragon.png'), frameW: 64, frameH: 48, scale: 2, animations: DRAGON_ANIMS },
  'elder-dragon': { src: art('elder-dragon.png'), frameW: 72, frameH: 54, scale: 2, animations: DRAGON_ANIMS },
  'ancient-dragon': { src: art('ancient-dragon.png'), frameW: 80, frameH: 60, scale: 2, animations: DRAGON_ANIMS },
  'kobold-digger': oldKobold('kobold-digger.png'),
  'kobold-woodcutter': oldKobold('kobold-woodcutter.png'),
  'kobold-researcher': oldKobold('kobold-researcher.png'),
  'kobold-miner': oldKobold('kobold-miner.png'),
  'kobold-herder': oldKobold('kobold-herder.png'),
  'kobold-shaman': oldKobold('kobold-shaman.png'),
  'kobold-scout': oldKobold('kobold-scout.png'),
  // Kobolds with no job yet. They mostly stand about.
  'kobold-idle': oldKobold('kobold-idle.png'),
  // Same layout as the other kobolds, but row 2 is a pointing "directing" pose.
  'kobold-chief': oldKobold('kobold-chief.png', { ...KOBOLD_ANIMS, direct: { row: 2, frames: 4, fps: 1 } }),
  // The Kogoat's own pile in a corner of the lair: the frame is its size, the row its newest metal.
  'goat-pile': {
    src: art('goat-pile.png'),
    frameW: 32,
    frameH: 16,
    scale: 2,
    animations: { copper: { row: 0, frames: 4, fps: 0 }, silver: { row: 1, frames: 4, fps: 0 }, gold: { row: 2, frames: 4, fps: 0 }, platinum: { row: 3, frames: 4, fps: 0 }, gems: { row: 4, frames: 4, fps: 0 } },
  },
  // The Kogoat: one row per form (its pupils vibrate on the second frame), and its horns poking out while it's buried.
  kogoat: {
    ...oldKobold('kogoat.png', {
      form0: { row: 0, frames: 2, fps: 0 },
      form1: { row: 1, frames: 2, fps: 0 },
      form2: { row: 2, frames: 2, fps: 0 },
      form3: { row: 3, frames: 2, fps: 0 },
      form4: { row: 4, frames: 2, fps: 0 },
      form5: { row: 5, frames: 2, fps: 0 },
      buried: { row: 6, frames: 1, fps: 0 },
    }),
  },
  // Hats for named kobolds, drawn so their head point sits on the kobold's. One frame per look.
  hats: { src: art('hats.png'), frameW: 12, frameH: 12, scale: OLD, head: OLD_HEAD, animations: { looks: { row: 0, frames: 6, fps: 0 } } },
  // The new 64x64 kobold strips.
  'kobold-dig': strip('dig_claws'),
  'kobold-scream': strip('scream'),
  'kobold-pickup': strip('pickup_copper'),
  'kobold-pat': strip('pat'),
  ...bubbleSprites(),
};

export interface ArtRef {
  sprite: string;
  anim: string;
}

/**
 * What each action is drawn with. Lines marked "stand-in" use old art until
 * the new strip arrives: add its sprite above (strip('...') for a 64x64 strip
 * with a JSON entry) and point the line at it. Room jobs use the room's own
 * sprite and its `work` row until then (see roomArt in scene.ts).
 */
export const ART = {
  dig: { sprite: 'kobold-dig', anim: 'main' },
  scream: { sprite: 'kobold-scream', anim: 'main' },
  pickup: { sprite: 'kobold-pickup', anim: 'main' },
  pat: { sprite: 'kobold-pat', anim: 'main' },
  /** stand-in: a digger standing still, until "sit and wait" arrives */
  wait: { sprite: 'kobold-digger', anim: 'walk' },
  /** stand-in */
  chiefWalk: { sprite: 'kobold-chief', anim: 'walk' },
  /** stand-in */
  chiefCarry: { sprite: 'kobold-chief', anim: 'carry' },
  /** stand-in */
  chiefDirect: { sprite: 'kobold-chief', anim: 'direct' },
  /** stand-in: shamans' chant between screams uses the old shaman work row */
  chant: { sprite: 'kobold-shaman', anim: 'work' },
  /** stand-in: standing about */
  stand: { sprite: 'kobold-idle', anim: 'walk' },
  /** stand-in: sleeping in the den is a still idle kobold for now */
  sleep: { sprite: 'kobold-idle', anim: 'walk' },
} satisfies Record<string, ArtRef>;

/** One sprite frame's size in scene pixels. */
export function drawnSize(sprite: string): { w: number; h: number } {
  const d = SPRITES[sprite];
  const k = d?.scale ?? 1;
  return { w: (d?.frameW ?? 0) * k, h: (d?.frameH ?? 0) * k };
}

/** The scene's width; its height comes from the room layout (see layout.ts). */
export const SCENE_W = 480;

// Canvas renderer tuned for sitting on a side screen all day:
// - wakes up only at the animation step (8/s normally, 1/s on low motion), never at 60fps
// - redraws only when the scene's fingerprint changed
// - draws only the rooms that are scrolled into view; each room's background is cached,
//   and so is the hoard's stack of layers
// - loads each picture only when it's first needed
// - stops completely while the tab or window is hidden

import { nth } from '../game/dice';
import type { GameState } from '../game/state';
import { paintBand, type TileName, type Tiles } from './backdrop';
import { bubbleOps, Chatter } from './chatter';
import { type Band, layout, sceneHeight } from './layout';
import { SCENE_W, SPRITES, TILES } from './manifest';
import { buildScene, opsKey, sceneKey, stepMs, type DrawOp } from './scene';

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private images = new Map<string, HTMLImageElement>();
  /** Sprites painted another colour, by sprite and colour: painted once. */
  private painted = new Map<string, HTMLCanvasElement>();
  private backdrops = new Map<string, { key: string; canvas: HTMLCanvasElement }>();
  private groups = new Map<string, { key: string; canvas: HTMLCanvasElement; x: number; y: number }>();
  private tiles: Partial<Record<TileName, HTMLImageElement>> = {};
  private timer: number | undefined;
  private lastKey = '';
  private running = false;
  private pending = false;
  readonly chatter = new Chatter();
  /** The scene's height: it changes when the warren gains, loses or swaps a room. */
  private h: number;
  /** Count of real canvas draws, shown in the debug readout. */
  draws = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private getState: () => GameState,
    /** The scrolling box around the canvas, if any: rooms outside it aren't drawn. */
    private view: HTMLElement | null = null,
  ) {
    canvas.width = SCENE_W;
    canvas.height = this.h = sceneHeight(layout(getState()));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D not available');
    this.ctx = ctx;
    for (const [name, src] of Object.entries(TILES)) this.tiles[name as TileName] = this.load(name, src);
    const soon = () => this.soon();
    view?.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', () => {
      this.fit();
      this.soon();
    });
    this.fit();
  }

  private load(id: string, src: string): HTMLImageElement {
    const img = new Image();
    img.onload = () => this.invalidate();
    img.onerror = () => console.warn(`Missing art for "${id}": ${src}`);
    img.src = src;
    return img;
  }

  /** A sprite's picture, loaded the first time it's asked for. */
  private image(id: string): HTMLImageElement | undefined {
    let img = this.images.get(id);
    if (!img && SPRITES[id]) {
      img = this.load(id, SPRITES[id].src);
      this.images.set(id, img);
    }
    return img;
  }

  /** The tiles, once they've all loaded. */
  private readyTiles(): Tiles | null {
    for (const img of Object.values(this.tiles)) if (!img?.complete || img.naturalWidth === 0) return null;
    return this.tiles as Tiles;
  }

  /** Scale the canvas up only in whole steps, so pixels stay crisp; shrink smoothly only when it doesn't fit at 1x. */
  fit() {
    const box = this.canvas.parentElement;
    const room = box?.clientWidth ?? SCENE_W;
    const k = room >= SCENE_W ? Math.floor(room / SCENE_W) : room / SCENE_W;
    this.canvas.style.width = `${Math.floor(SCENE_W * k)}px`;
    this.canvas.style.height = `${Math.floor(this.h * k)}px`;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.invalidate();
    this.loop();
  }

  stop() {
    this.running = false;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Force the next step to redraw (e.g. art finished loading). */
  invalidate() {
    this.lastKey = '';
  }

  /** Redraw at the next frame (after a scroll), without waiting for the step. */
  private soon() {
    if (!this.running || this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      if (this.running) this.render(Date.now());
    });
  }

  private loop = () => {
    if (!this.running) return;
    const now = Date.now();
    this.render(now);
    // Sleep until the next animation step boundary.
    const step = stepMs(this.getState().settings.motion);
    this.timer = window.setTimeout(this.loop, step - (now % step) + 2);
  };

  /** The rows of the scene that are on screen, in scene pixels. */
  private visible(): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    if (r.height <= 0) return [0, this.h];
    const k = r.height / this.h;
    let top = 0;
    let bottom = window.innerHeight;
    if (this.view) {
      const v = this.view.getBoundingClientRect();
      top = Math.max(top, v.top);
      bottom = Math.min(bottom, v.bottom);
    }
    const y0 = Math.max(0, Math.floor((top - r.top) / k));
    const y1 = Math.min(this.h, Math.ceil((bottom - r.top) / k));
    return y1 > y0 ? [y0, y1] : [0, 0];
  }

  render(now: number) {
    const state = this.getState();
    const scene = buildScene(state, now);
    const h = sceneHeight(scene.bands);
    if (h !== this.h) {
      // a room came or went: resize (which clears the canvas) and draw everything again
      this.h = this.canvas.height = h;
      this.fit();
      this.lastKey = '';
    }
    // the noises carry on for every room, but only the rooms on screen get drawn
    const bubbles = this.chatter.update(now, scene.speakers);
    const [y0, y1] = this.visible();
    const bands = scene.bands.filter((b) => b.top < y1 && b.top + b.height > y0);
    const onScreen = (o: DrawOp) => {
      const d = SPRITES[o.sprite];
      const h = (d?.frameH ?? 0) * (d?.scale ?? 1);
      return o.y < y1 && o.y + h > y0;
    };
    const ops = [...scene.ops, ...bubbleOps(bubbles, state.settings.motion === 'low', SCENE_W)].filter(onScreen);
    const key = `${y0},${y1}${this.readyTiles() ? 't' : ''}|${sceneKey(bands, ops)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.draw(bands, ops);
  }

  private backdrop(b: Band): HTMLCanvasElement | null {
    const tiles = this.readyTiles();
    if (!tiles) return null;
    let c = this.backdrops.get(b.room);
    if (!c || c.key !== b.key) {
      const canvas = c?.canvas ?? document.createElement('canvas');
      canvas.width = SCENE_W;
      canvas.height = b.height;
      const ctx = canvas.getContext('2d');
      if (ctx) paintBand(ctx, b, tiles);
      c = { key: b.key, canvas };
      this.backdrops.set(b.room, c);
    }
    return c.canvas;
  }

  /** A run of grouped ops (the hoard's layers) drawn once into its own picture, and redrawn only when they change. */
  private group(name: string, ops: DrawOp[]): { canvas: HTMLCanvasElement; x: number; y: number } | null {
    const key = opsKey(ops);
    const c = this.groups.get(name);
    if (c && c.key === key) return c;
    for (const o of ops) {
      const img = this.image(o.sprite);
      if (!img?.complete || img.naturalWidth === 0) return null; // not loaded yet: draw the layers one by one meanwhile
    }
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const o of ops) {
      const d = SPRITES[o.sprite];
      const k = d?.scale ?? 1;
      x0 = Math.min(x0, o.x);
      y0 = Math.min(y0, o.y);
      x1 = Math.max(x1, o.x + (d?.frameW ?? 0) * k);
      y1 = Math.max(y1, o.y + (d?.frameH ?? 0) * k);
    }
    const canvas = c?.canvas ?? document.createElement('canvas');
    canvas.width = Math.max(1, x1 - x0);
    canvas.height = Math.max(1, y1 - y0);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    for (const o of ops) this.drawOp(ctx, { ...o, x: o.x - x0, y: o.y - y0 });
    const g = { key, canvas, x: x0, y: y0 };
    this.groups.set(name, g);
    return g;
  }

  /** A sprite's whole sheet in another colour: its own light and dark, and where there was nothing there still is. */
  private tinted(sprite: string, tint: string, img: HTMLImageElement): CanvasImageSource {
    const key = `${sprite}|${tint}`;
    const have = this.painted.get(key);
    if (have) return have;
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return img;
    ctx.drawImage(img, 0, 0);
    ctx.globalCompositeOperation = 'color';
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(img, 0, 0);
    this.painted.set(key, canvas);
    return canvas;
  }

  private draw(bands: Band[], ops: DrawOp[]) {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    for (const b of bands) {
      const bg = this.backdrop(b);
      if (bg) ctx.drawImage(bg, 0, b.top);
      else {
        ctx.fillStyle = '#1d1622';
        ctx.fillRect(0, b.top, SCENE_W, b.height);
      }
    }
    for (let i = 0; i < ops.length; i++) {
      const op = nth(ops, i);
      const g = op.group;
      if (g) {
        let j = i;
        while (j + 1 < ops.length && ops[j + 1]?.group === g) j++;
        const run = ops.slice(i, j + 1);
        const pic = this.group(g, run);
        if (pic) ctx.drawImage(pic.canvas, pic.x, pic.y);
        else for (const o of run) this.drawOp(ctx, o);
        i = j;
        continue;
      }
      this.drawOp(ctx, op);
    }
    this.draws++;
  }

  private drawOp(ctx: CanvasRenderingContext2D, op: DrawOp) {
    const def = SPRITES[op.sprite];
    const img = this.image(op.sprite);
    if (!def) return;
    const a = def.animations[op.anim];
    const k = def.scale ?? 1;
    const w = def.frameW * k;
    const h = def.frameH * k;
    const sx = op.frame * def.frameW;
    const sy = (a?.row ?? 0) * def.frameH;
    if (img && !img.complete) return; // still loading; it redraws once it's in, rather than flashing a pink box
    if (!img || img.naturalWidth === 0) {
      // art missing: draw a box so it's obvious what didn't load
      ctx.fillStyle = '#ff00ff';
      ctx.fillRect(op.x, op.y, w, h);
      return;
    }
    const pic = op.tint ? this.tinted(op.sprite, op.tint, img) : img;
    if (op.flip) {
      ctx.save();
      ctx.translate(op.x + w, op.y);
      ctx.scale(-1, 1);
      ctx.drawImage(pic, sx, sy, def.frameW, def.frameH, 0, 0, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(pic, sx, sy, def.frameW, def.frameH, op.x, op.y, w, h);
    }
  }
}

// Canvas renderer tuned for sitting on a side screen all day:
// - wakes up only at the animation step (8/s normally, 1/s on low motion), never at 60fps
// - redraws only when the scene's fingerprint changed
// - draws only the rooms that are scrolled into view; each room's background is cached
// - stops completely while the tab or window is hidden

import type { GameState } from '../game/state';
import { paintBand } from './backdrop';
import { bubbleOps, Chatter } from './chatter';
import { type Band, SCENE_H } from './layout';
import { SCENE_W, SPRITES } from './manifest';
import { buildScene, sceneKey, stepMs, type DrawOp } from './scene';

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private images = new Map<string, HTMLImageElement>();
  private backdrops = new Map<string, { key: string; canvas: HTMLCanvasElement }>();
  private timer: number | undefined;
  private lastKey = '';
  private running = false;
  private pending = false;
  readonly chatter = new Chatter();
  /** Count of real canvas draws, shown in the debug readout. */
  draws = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private getState: () => GameState,
    /** The scrolling box around the canvas, if any: rooms outside it aren't drawn. */
    private view: HTMLElement | null = null,
  ) {
    canvas.width = SCENE_W;
    canvas.height = SCENE_H;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D not available');
    this.ctx = ctx;
    for (const [id, def] of Object.entries(SPRITES)) {
      const img = new Image();
      img.onload = () => this.invalidate();
      img.onerror = () => console.warn(`Missing sprite sheet for "${id}": ${def.src}`);
      img.src = def.src;
      this.images.set(id, img);
    }
    const soon = () => this.soon();
    view?.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', () => {
      this.fit();
      this.soon();
    });
    this.fit();
  }

  /** Scale the canvas up only in whole steps, so pixels stay crisp; shrink smoothly only when it doesn't fit at 1x. */
  fit() {
    const box = this.canvas.parentElement;
    const room = box?.clientWidth ?? SCENE_W;
    const k = room >= SCENE_W ? Math.floor(room / SCENE_W) : room / SCENE_W;
    this.canvas.style.width = `${Math.floor(SCENE_W * k)}px`;
    this.canvas.style.height = `${Math.floor(SCENE_H * k)}px`;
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
    if (r.height <= 0) return [0, SCENE_H];
    const k = r.height / SCENE_H;
    let top = 0;
    let bottom = window.innerHeight;
    if (this.view) {
      const v = this.view.getBoundingClientRect();
      top = Math.max(top, v.top);
      bottom = Math.min(bottom, v.bottom);
    }
    const y0 = Math.max(0, Math.floor((top - r.top) / k));
    const y1 = Math.min(SCENE_H, Math.ceil((bottom - r.top) / k));
    return y1 > y0 ? [y0, y1] : [0, 0];
  }

  render(now: number) {
    const state = this.getState();
    const scene = buildScene(state, now);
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
    const key = `${y0},${y1}|${sceneKey(bands, ops)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.draw(bands, ops);
  }

  private backdrop(b: Band): HTMLCanvasElement {
    let c = this.backdrops.get(b.room);
    if (!c || c.key !== b.key) {
      const canvas = c?.canvas ?? document.createElement('canvas');
      canvas.width = SCENE_W;
      canvas.height = b.height;
      const ctx = canvas.getContext('2d');
      if (ctx) paintBand(ctx, b);
      c = { key: b.key, canvas };
      this.backdrops.set(b.room, c);
    }
    return c.canvas;
  }

  private draw(bands: Band[], ops: DrawOp[]) {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    for (const b of bands) ctx.drawImage(this.backdrop(b), 0, b.top);
    for (const op of ops) {
      const def = SPRITES[op.sprite];
      const img = this.images.get(op.sprite);
      if (!def) continue;
      const a = def.animations[op.anim];
      const k = def.scale ?? 1;
      const w = def.frameW * k;
      const h = def.frameH * k;
      const sx = op.frame * def.frameW;
      const sy = (a?.row ?? 0) * def.frameH;
      if (img && !img.complete) continue; // still loading; it redraws once it's in, rather than flashing a pink box
      if (!img || img.naturalWidth === 0) {
        // art missing: draw a box so it's obvious what didn't load
        ctx.fillStyle = '#ff00ff';
        ctx.fillRect(op.x, op.y, w, h);
        continue;
      }
      if (op.flip) {
        ctx.save();
        ctx.translate(op.x + w, op.y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, sx, sy, def.frameW, def.frameH, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(img, sx, sy, def.frameW, def.frameH, op.x, op.y, w, h);
      }
    }
    this.draws++;
  }
}

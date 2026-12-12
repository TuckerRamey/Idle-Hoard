// Kobold noises: now and then one kobold says something ("weh", "yip", "kzzt", "mlem"
// or a little tune), and kobolds near it may echo it, which can ripple on
// through the warren. Cosmetic only: it lives in the renderer, is never saved
// and has no effect on the game. It pauses with the renderer while the tab is
// hidden.
//
// How a ripple spreads: each kobold that makes the noise picks up to `picks`
// kobolds within the ripple's radius who aren't on cooldown and haven't been
// part of it yet, and each echoes with `echoChance`. The radius grows with
// every kobold that echoes, so a big ripple starts reaching into the rooms
// above and below. The odds of a ripple's size come only from `picks` and
// `echoChance` (a branching process, charted in balance/charts.html); the
// radius only decides how far it reaches.

import { NOISES, type Noise, SPRITES } from './manifest';
import type { DrawOp, Speaker } from './scene';

export const CHATTER = {
  /** A new noise starts somewhere every this many ms, picked at random between the two. */
  startMinMs: 20_000,
  startMaxMs: 40_000,
  /** Each kobold that makes the noise can pass it to this many near it... */
  picks: 2,
  /** ...and each of those echoes it with this chance. */
  echoChance: 0.4,
  /** An echo comes this long after the noise it answers. */
  delayMinMs: 400,
  delayMaxMs: 1200,
  /** Reach in scene pixels: this much, plus a little more for every kobold that has echoed it, up to the max. */
  radiusBase: 96,
  radiusPerEcho: 16,
  radiusMax: 480,
  /** After making a noise, a kobold stays quiet this long. */
  cooldownMs: 15_000,
  /** A bubble's pop-in, hold and pop-out. */
  bubbleMs: 1100,
  /** A gap longer than this (the tab was hidden) drops any ripple in progress. */
  staleMs: 5000,
};

export function rippleRadius(echoes: number): number {
  return Math.min(CHATTER.radiusMax, CHATTER.radiusBase + CHATTER.radiusPerEcho * echoes);
}

interface Ripple {
  noise: Noise;
  /** Kobolds that have echoed it so far (not counting the first). */
  echoes: number;
  /** Everyone who has spoken in it or is about to, so nobody repeats within one ripple. */
  members: Set<string>;
}

export interface Bubble {
  speaker: Speaker;
  noise: Noise;
  /** Ms since it popped up. */
  age: number;
}

export class Chatter {
  private cooldown = new Map<string, number>();
  private said = new Map<string, { noise: Noise; at: number }>();
  private queue: { id: string; at: number; ripple: Ripple }[] = [];
  private nextStart = -1;
  private last = -Infinity;
  /** Noises made, for tests and the debug readout. */
  spoken = 0;

  constructor(private rand: () => number = Math.random) {}

  private between(a: number, b: number) {
    return a + (b - a) * this.rand();
  }

  private speak(s: Speaker, ripple: Ripple, now: number, near: Speaker[]) {
    this.said.set(s.id, { noise: ripple.noise, at: now });
    this.cooldown.set(s.id, now + CHATTER.cooldownMs);
    ripple.members.add(s.id);
    this.spoken++;
    // who it might pass to: near enough, quiet, and not already in this ripple
    const r = rippleRadius(ripple.echoes);
    const r2 = r * r;
    const pool = near.filter(
      (o) => !ripple.members.has(o.id) && (this.cooldown.get(o.id) ?? 0) <= now && (o.x - s.x) ** 2 + (o.y - s.y) ** 2 <= r2,
    );
    for (let k = 0; k < CHATTER.picks && pool.length; k++) {
      const o = pool.splice(Math.floor(this.rand() * pool.length), 1)[0];
      if (this.rand() >= CHATTER.echoChance) continue;
      ripple.members.add(o.id);
      this.queue.push({ id: o.id, at: now + this.between(CHATTER.delayMinMs, CHATTER.delayMaxMs), ripple });
    }
  }

  /** Move time on to `now`, with the kobolds on screen; returns the bubbles showing. */
  update(now: number, speakers: Speaker[]): Bubble[] {
    if (now - this.last > CHATTER.staleMs) {
      // just started, or back from being hidden: start fresh rather than replaying what was missed
      this.queue = [];
      this.said.clear();
      this.nextStart = now + this.between(CHATTER.startMinMs, CHATTER.startMaxMs);
    }
    this.last = now;
    const byId = new Map(speakers.map((s) => [s.id, s]));

    // echoes that are due
    if (this.queue.length) {
      const due = this.queue.filter((q) => q.at <= now).sort((a, b) => a.at - b.at);
      this.queue = this.queue.filter((q) => q.at > now);
      for (const q of due) {
        const s = byId.get(q.id);
        if (!s || (this.cooldown.get(q.id) ?? 0) > now) continue;
        q.ripple.echoes++;
        this.speak(s, q.ripple, now, speakers);
      }
    }

    // a new noise
    if (now >= this.nextStart) {
      this.nextStart = now + this.between(CHATTER.startMinMs, CHATTER.startMaxMs);
      const quiet = speakers.filter((s) => (this.cooldown.get(s.id) ?? 0) <= now);
      if (quiet.length) {
        const s = quiet[Math.floor(this.rand() * quiet.length)];
        const noise = NOISES[Math.floor(this.rand() * NOISES.length)];
        this.speak(s, { noise, echoes: 0, members: new Set() }, now, speakers);
      }
    }

    const out: Bubble[] = [];
    for (const [id, b] of this.said) {
      const age = now - b.at;
      if (age >= CHATTER.bubbleMs) {
        this.said.delete(id);
        continue;
      }
      const s = byId.get(id);
      if (s) out.push({ speaker: s, noise: b.noise, age });
    }
    if (this.cooldown.size > 200) for (const [id, until] of this.cooldown) if (until <= now) this.cooldown.delete(id);
    return out;
  }
}

/**
 * The draw ops for the bubbles: the tail tip on the kobold's head point. A kobold facing right gets the
 * tail on the left (bubbles are never mirrored, so the words read the right way). Low motion shows the still bubble.
 */
export function bubbleOps(bubbles: Bubble[], low: boolean, sceneW: number): DrawOp[] {
  const ops: DrawOp[] = [];
  for (const b of bubbles) {
    const base = `bubble-${b.noise}-${b.speaker.right ? 'l' : 'r'}`;
    const id = low ? `${base}-still` : base;
    const d = SPRITES[id];
    if (!d) continue;
    let frame = 0;
    if (!low) {
      let p = b.age;
      const ds = d.animations.pop.durations ?? [];
      frame = ds.length - 1;
      for (let i = 0; i < ds.length; i++) {
        if (p < ds[i]) {
          frame = i;
          break;
        }
        p -= ds[i];
      }
    }
    const [ax, ay] = d.anchor ?? [0, 0];
    const x = Math.max(0, Math.min(sceneW - d.frameW, Math.round(b.speaker.x - ax)));
    ops.push({ sprite: id, anim: 'pop', frame, x, y: Math.max(0, Math.round(b.speaker.y - ay)) });
  }
  return ops;
}

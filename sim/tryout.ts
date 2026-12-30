// Trying things out. For the few choices that matter and can't be judged by
// rule, the player copies the warren, does each thing on its own copy, plays on
// for some hours and keeps the best. The copies roll different dice from the
// real warren, and the same dice as each other.

import { sizeForHoard } from '../src/game/dragon';
import { hoardValue } from '../src/game/economy';
import { population } from '../src/game/rooms';
import type { GameState } from '../src/game/state';
import { coarsely } from './clock';
import type { Ctx } from './types';
import { copyOf } from './util';

export interface Option {
  name: string;
  act(c: Ctx): void;
}

/** How well a warren is doing: how big its dragon is, how big its hoard lets it get, and its kobolds. */
export function standing(s: GameState): number {
  return s.dragon.size + 0.7 * sizeForHoard(hoardValue(s)) + 40 * Math.log(1 + population(s));
}

export function tryOut(c: Ctx, hours: number, options: Option[]): string {
  let best = options[0]!.name;
  let top = -Infinity;
  for (const o of options) {
    let score = 0;
    for (const salt of [1, 2]) {
      const copy: Ctx = { ...c, s: copyOf(c.s, salt), trying: true, diary: [] };
      o.act(copy);
      coarsely(() => c.playOn(copy, copy.now + hours * 3_600_000));
      score += standing(copy.s);
    }
    if (score > top + 0.5) {
      top = score;
      best = o.name;
    }
  }
  return best;
}

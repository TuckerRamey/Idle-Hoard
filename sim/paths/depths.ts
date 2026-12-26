// The Depths, as built: a warren that starts as a small band, grows from its
// brood room, works by lantern light, holds off what comes up out of the dark
// and moves down whenever a depth is finished, until a depth beats it.

import { lineageFor } from '../../src/game/bloodline';
import { deepRaidStrength } from '../../src/game/deep-raids';
import { homeDefence } from '../../src/game/defence';
import { bandOf, dangerAt, depthDone, goalSize, stairCost } from '../../src/game/depths';
import { carryPlan, moveDown } from '../../src/game/descend';
import { beds, food } from '../../src/game/economy';
import { newRunsOpen, siteOpen } from '../../src/game/legacy';
import { oilNeed } from '../../src/game/light';
import { buildRoom, changeBlocked } from '../../src/game/room-actions';
import { fits, population, roomFor } from '../../src/game/rooms';
import { mult } from '../../src/game/research';
import type { GameState } from '../../src/game/state';
import { TUNING } from '../../src/game/tuning';
import type { Ctx, Path } from '../types';
import { DAY_MS, note } from '../util';
import { keepTraits, pickDeepest } from './line-choices';

const DEPTHS = 'depths';

/** Can the next warren settle below, if it descends from the line's best for it? */
function openTo(s: GameState): boolean {
  const next = lineageFor(s, DEPTHS);
  return !!next.deep && siteOpen(s, DEPTHS, next.era, next.bloodline);
}

/** How much of the warren's strength at home stands up to the next thing out of the dark (1: an even fight). */
function holds(c: Ctx, depth = c.s.legacy.depth): number {
  const more = dangerAt(depth) / dangerAt(c.s.legacy.depth);
  return homeDefence(c.s, c.now).total / Math.max(1, deepRaidStrength(c.s) * more);
}

/** Oil a herder renders an hour. */
const perHerder = (s: GameState) => TUNING.depths.oilPerHerder * mult(s, 'oil');

/** The most stores that can come along without leaving more than a sliver of the hoard behind. */
function pack(s: GameState) {
  s.legacy.carryStores = 0;
  const all = carryPlan(s).worth;
  for (const share of [0.5, 0.35, 0.2, 0.1]) {
    s.legacy.carryStores = share;
    if (carryPlan(s).worth >= all * 0.95) return;
  }
}

/** Since when each warren has been ready for its next depth but too weak for it. */
const waiting = new WeakMap<object, { depth: number; since: number }>();

export const depths: Path = {
  id: 'depths',
  name: 'The Depths',
  stepName: 'depth',
  open: openTo,
  sendOff(s) {
    keepTraits(s);
    pickDeepest(s);
    s.legacy.nextSite = DEPTHS;
  },
  visit(c) {
    const { s } = c;
    if (!s.rooms.watch && population(s) >= 45 && !changeBlocked(s, 'watch') && buildRoom(s, 'watch', c.now)) note(c, 'Built: the watch');
    if (!depthDone(s) || s.dragon.raid || s.deepRaid.warned) return;
    // a depth it can't hold yet is worth two days of growing first, and then it goes anyway
    const next = s.legacy.depth + 1;
    const wait = waiting.get(s.legacy);
    const since = wait?.depth === next ? wait.since : c.now;
    waiting.set(s.legacy, { depth: next, since });
    if (holds(c, next) < 1 && c.now - since < 2 * DAY_MS) return;
    pack(s);
    const said = moveDown(s, c.now);
    if (said.length) note(c, said[0]!);
  },
  crews(c) {
    const { s } = c;
    const pop = population(s);
    const out: ReturnType<Path['crews']> = [];
    if (bandOf(s.legacy.depth) === 1) out.push({ room: 'pumps', n: TUNING.depths.pumpers + 1, first: true });
    // enough herders to keep the lanterns lit
    if (s.oil < 200)
      out.push({ room: roomFor(s, 'pens'), n: Math.min(fits(s, roomFor(s, 'pens')), Math.ceil((oilNeed(s) * 1.1) / perHerder(s)) + 1) });
    // guards until the next thing out of the dark would probably be beaten
    if (s.rooms.watch && s.dragon.hatched && holds(c) < 1.25)
      out.push({ room: 'watch', n: Math.min(fits(s, 'watch'), Math.ceil(pop * 0.2)) });
    // nobody wanders in down here, so a small band hatches more before it does anything else
    if (beds(s) > pop && food(s).factor >= 1)
      out.push({ room: 'brood', n: Math.min(fits(s, 'brood'), Math.max(8, Math.ceil(pop * 0.2))), first: pop < 120 });
    return out;
  },
  weight: ({ s }, kind) => (kind === 'explore' && !s.legacy.stairFound ? 3 : 1),
  metal: () => null,
  unfinished(s) {
    if (!newRunsOpen(s)) return null;
    // there's always another stair: it goes on until a depth beats it
    return depthDone(s) ? `going down to depth ${s.legacy.depth + 1}` : `depth ${s.legacy.depth}`;
  },
  step: (s) => Math.max(s.legacy.depth, 0, ...s.legacy.line.map((e) => e.depth ?? 0)),
  blocker(s) {
    const d = s.legacy.depth;
    const f = food(s);
    if (f.factor < 0.5)
      return {
        wall: 'warren',
        text: `feeding everyone at depth ${d}: ${population(s).toLocaleString('en-US')} kobolds with ${beds(s).toLocaleString('en-US')} beds and greens for ${Math.round(f.factor * 100)}% of them`,
      };
    if (depthDone(s)) return null;
    const strong = deepRaidStrength(s);
    // everyone at home and the dragon rested: what it could have stood up with
    const rested = {
      ...s,
      idle: s.idle + Object.values(s.crews).reduce((a, b) => a + b, 0) - (s.crews.watch ?? 0),
      dragon: { ...s.dragon, raid: null, restUntil: 0 },
    };
    const ours = homeDefence(rested, s.lastTick).total;
    if (ours < strong * 0.8)
      return { wall: 'strength', text: `what comes up at depth ${d}: ${Math.round(strong)} strong, the warren ${Math.round(ours)}` };
    if (s.dragon.size < goalSize(d))
      return { wall: 'size', text: `depth ${d} asks for a dragon of ${goalSize(d)} paces: it was ${Math.round(s.dragon.size)}` };
    return { wall: 'warren', text: `the stair at depth ${d}: ${Math.round((s.legacy.stairPts / stairCost(s)) * 100)}% found` };
  },
};

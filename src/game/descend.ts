// Moving down a depth (plan 6, step 6): the warren leaves its work rooms and
// discoveries behind and digs fresh ones a level below. Everyone comes along,
// with what they can carry: the dragon 40 weight a pace and each kobold 100
// (combat's loads), both ×2 since they can walk the stair several times. The
// hoard goes best worth for its weight first; the player sets a share of the
// kobolds' loads for stores instead. A few kobolds are lost on the stair.

import { artTotal } from './art';
import { GEMS, METALS, RESOURCES, type ResourceId } from './data';
import { bandOf, BANDS, depthDanger, depthDone, digDepthRooms } from './depths';
import { guardedTarget } from './snoop';
import { depthOf } from './state';
import { fits, population, settle, working } from './rooms';
import { recordDeath } from './fears';
import type { GameState } from './state';
import { TUNING } from './tuning';

const D = TUNING.depths;
/** Rooms that aren't work rooms come along as they are: the lair (the dragon needs it), the den, the lab, the shaman circle, the workshop, and the Watch (it marches down with the warren). */
const FIXED = new Set(['lair', 'den', 'lab', 'shrine', 'crafter', 'watch']);
const W = TUNING.combat.weight;

/** What the warren can carry down: the dragon's load and the kobolds'. */
export function loads(state: GameState): { dragon: number; kobolds: number } {
  return {
    dragon: state.dragon.size * TUNING.combat.dragonCarry * D.walkLoads,
    kobolds: population(state) * TUNING.combat.koboldCarry * D.walkLoads,
  };
}

const STORES: ResourceId[] = ['wood', 'stone', 'greens', 'meat', 'iron'];
const storeWeight = (r: ResourceId) => (r === 'iron' ? W.iron : D.storeWeight);

export interface CarryPlan {
  /** What comes along, by metal and gem id, and by store. */
  metals: Partial<Record<ResourceId, number>>;
  gems: Record<string, number>;
  stores: Partial<Record<ResourceId, number>>;
  /** Raw worth carried, and on the hoard now. */
  worth: number;
  hoard: number;
}

/**
 * What moving down would take. The hoard gets the dragon's load and the
 * kobolds' load less their store share, best worth for its weight first; the
 * stores share takes stores in proportion to what's held.
 */
export function carryPlan(state: GameState): CarryPlan {
  const l = loads(state);
  const share = Math.max(0, Math.min(0.5, state.legacy.carryStores));
  let left = l.dragon + l.kobolds * (1 - share);
  // every kind of hoard piece, best worth for its weight first
  const items: { kind: 'metal' | 'gem'; id: string; value: number; weight: number; n: number }[] = [
    ...METALS.map((m) => ({
      kind: 'metal' as const,
      id: m,
      value: RESOURCES.find((r) => r.id === m)!.value ?? 0,
      weight: W.coin,
      n: Math.floor(state.res[m]),
    })),
    ...GEMS.map((g) => ({ kind: 'gem' as const, id: g.id, value: g.value, weight: W.gem, n: Math.floor(state.gems[g.id] ?? 0) })),
  ].sort((a, b) => b.value / b.weight - a.value / a.weight);
  const plan: CarryPlan = { metals: {}, gems: {}, stores: {}, worth: 0, hoard: 0 };
  for (const it of items) {
    plan.hoard += it.n * it.value;
    const take = Math.max(0, Math.min(it.n, Math.floor(left / it.weight + 1e-9)));
    left -= take * it.weight;
    plan.worth += take * it.value;
    if (it.kind === 'metal') plan.metals[it.id as ResourceId] = take;
    else plan.gems[it.id] = take;
  }
  // artifacts and the makers' pieces always come: the kobolds would sooner leave the Chief
  for (const a of state.artifacts) {
    plan.hoard += a.worth;
    plan.worth += a.worth;
  }
  plan.hoard += artTotal(state);
  plan.worth += artTotal(state);
  // stores: the share of the kobolds' load, plus whatever the hoard left over, in proportion to what's held
  const room = l.kobolds * share + left;
  const held = STORES.reduce((a, r) => a + state.res[r] * storeWeight(r), 0);
  const f = held > 0 ? Math.min(1, room / held) : 1;
  for (const r of STORES) plan.stores[r] = Math.floor(state.res[r] * f);
  return plan;
}

/** Kobolds the stair would take. */
export function stairLosses(state: GameState): number {
  return Math.round(
    population(state) * D.stairLoss * (depthDanger(state, depthOf(state) + 1) / D.danger) * (watchFull(state) ? 1 - D.watchStair : 1),
  );
}

/** Is the Watch at full strength: every spot in the room filled? */
export function watchFull(state: GameState): boolean {
  return !!state.rooms.watch && fits(state, 'watch') > 0 && working(state, 'watch') >= fits(state, 'watch');
}

/**
 * Move the warren down a depth, once the depth is finished. Returns chronicle
 * lines, or none if it can't go yet.
 */
export function moveDown(state: GameState, t: number): string[] {
  if (!depthDone(state)) return [];
  const leg = state.legacy;
  const plan = carryPlan(state);
  const lost = stairLosses(state);
  const out: string[] = [];
  // what can't be carried stays behind
  for (const m of METALS) state.res[m] = plan.metals[m] ?? 0;
  for (const g of GEMS) state.gems[g.id] = plan.gems[g.id] ?? 0;
  for (const r of STORES) state.res[r] = plan.stores[r] ?? 0;
  // the discoveries stay behind; their kobolds come back to the crowd
  for (const d of state.discoveries) state.idle += d.n;
  state.discoveries = [];
  state.explore.found = 0;
  state.explore.points = 0;
  // so do the guarded places, but for one the dragon is at right now
  state.explore.guarded = state.explore.guarded.filter((g) => state.dragon.raid?.target === guardedTarget(g).id);
  state.explore.secrets = null;
  // the work rooms are dug fresh, the crowd in them goes on digging
  const crews = { ...state.crews };
  const from = depthOf(state);
  leg.depth = from + 1;
  const watch = state.rooms.watch;
  settle(state, 'depths');
  if (watch) state.rooms.watch = watch;
  digDepthRooms(state);
  for (const [key, n] of Object.entries(crews)) {
    // a dig crew stays with its room, if the room is still there
    const room = key.startsWith('dig:') ? key.slice(4) : key;
    if (!state.rooms[room] && !FIXED.has(room) && n > 0) {
      state.idle += n;
      delete state.crews[key];
    }
  }
  // named kobolds whose room stayed behind join the crowd for now
  for (const k of state.named) if (k.room !== 'idle' && !state.rooms[k.room] && !FIXED.has(k.room)) k.room = 'idle';
  // the stair takes a few
  let took = 0;
  for (let i = 0; i < lost && state.idle >= 1; i++) {
    state.idle -= 1;
    took++;
    const line = recordDeath(state, 'the stair down', 'the stair down', t);
    if (line) out.push(line);
  }
  leg.stairPts = 0;
  leg.stairFound = false;
  const left = plan.hoard > 0 ? Math.round((1 - plan.worth / plan.hoard) * 100) : 0;
  const band = bandOf(leg.depth) !== bandOf(from) ? ` ${BANDS[bandOf(leg.depth)]} begins here: the warren digs its own kind of rooms.` : '';
  out.unshift(
    `The warren went down the stair to depth ${leg.depth}.${band} The dragon went first, with its mouth full.${left > 0 ? ` About ${left}% of the hoard's worth had to stay behind.` : ' They carried the whole hoard.'}${took ? ` ${took} kobold${took === 1 ? '' : 's'} didn't make it to the bottom.` : ''}`,
  );
  return out;
}

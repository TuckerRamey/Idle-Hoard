// What elders' ways do as time passes (ways.ts holds what they do to rates).
// Each keeps its own clock on its elder, in hours, so catching up after a day
// away plays out the same as watching.

import { elderBonus, fullName, addHistory } from './named';
import { lineColonies } from './colonies';
import { type ResourceId, ROOMS, resourceDef } from './data';
import { pick } from './dice';
import { addGem, capacity, dig, digPerKobold, gemFits, lairFree, rawHoardValue, roomOutput } from './economy';
import { expeditionOddity, pointsForNext, randomGem } from './expeditions';
import { refitting, roomFor, roomSize, working } from './rooms';
import { roomOpen } from './named';
import { siteKind, siteSeat } from './colony-sites';
import { refineStep } from './shaman';
import type { GameState, NamedKobold } from './state';
import { TUNING } from './tuning';
import { CARGO, hasWay, wayElder } from './ways';

const W = TUNING.ways;

/** Move one of an elder's clocks on by `h`, and say whether it has passed `every`. If so it starts again. */
function due(k: NamedKobold, clock: string, h: number, every: number): boolean {
  const t = (k.clock[clock] ?? 0) + h;
  const now = t >= every - 1e-9;
  k.clock[clock] = now ? 0 : t;
  return now;
}

const n0 = (n: number) => Math.floor(n).toLocaleString('en-US');

/** Are there snacks this step? Asked first, so a whole step is worked (and eaten) the same way. */
export function snackStep(state: GameState) {
  state.snacks =
    hasWay(state, roomFor(state, 'fields'), 'snack-giver') && state.res.greens > W.snackOver * capacity(state, 'greens');
}

/** Greens that didn't fit: a Composter digs them into the fields. */
export function compost(state: GameState, lost: number) {
  const room = roomFor(state, 'fields');
  const r = state.rooms[room];
  if (!(lost > 0) || !r || !hasWay(state, room, 'composter')) return;
  r.size += lost / (W.compostGreens * Math.max(W.compostFrom, r.size));
}

/** The smallest room that could be dug, other than this one. */
function smallestRoom(state: GameState, not: string): string | null {
  let best: string | null = null;
  for (const def of ROOMS) {
    if (def.id === not || def.parent || !state.rooms[def.id] || !roomOpen(state, def.id) || refitting(state, def.id)) continue;
    if (best === null || roomSize(state, def.id) < roomSize(state, best)) best = def.id;
  }
  return best;
}

/** A Lender's crew digs elsewhere for the share of its work that didn't fit in the store. */
export function lend(state: GameState, kind: 'grove' | 'quarry', made: number, kept: number, hours: number) {
  const room = roomFor(state, kind);
  if (!(made > kept + 1e-9) || !hasWay(state, room, 'lender')) return;
  const to = smallestRoom(state, room);
  if (to) dig(state, to, working(state, room) * hours * (1 - kept / made) * digPerKobold(state, to));
}

/** The shamans' work for a step: at once, or saved up for a Great chanter's chant. Returns chronicle lines. */
export function shamanStep(state: GameState, work: number, h: number, rand: () => number): string[] {
  const room = roomFor(state, 'shrine');
  const lines: string[] = [];
  const gambler = wayElder(state, room, 'gambler');
  if (gambler && work > 0) {
    gambler.clock.batch = (gambler.clock.batch ?? 0) - h;
    if (gambler.clock.batch <= 0) {
      const q = rand();
      gambler.clock.batch = W.gambleHours;
      gambler.clock.luck = q < W.gambleJump ? 1 : q < W.gambleJump + W.gambleSoup ? 2 : 0;
      if (gambler.clock.luck === 2) lines.push(`${fullName(gambler)} bet on this batch and lost. It is soup. It isn't good soup.`);
    }
  }
  const chanter = wayElder(state, room, 'great-chanter');
  if (!chanter) return [...lines, ...refineStep(state, work)];
  chanter.clock.chant = (chanter.clock.chant ?? 0) + work;
  if (!due(chanter, 'chantHours', h, W.chantEvery)) return lines;
  const all = chanter.clock.chant * (1 + W.chantMore);
  chanter.clock.chant = 0;
  if (all <= 0) return lines;
  const before = rawHoardValue(state);
  lines.push(...refineStep(state, all));
  const made = rawHoardValue(state) - before;
  if (made >= 1) lines.push(`${fullName(chanter)} led the great chant. The whole warren heard it, and the hoard is worth ${n0(made)} more.`);
  return lines;
}

const TREASURES = [
  'Extremely Good Goblet',
  'Second-best Crown',
  'Spoon of Destiny',
  'Hat Made of Plate',
  'Golden Sock',
  'Portrait of Themselves',
  'Bowl That Is Also a Helmet',
  'Very Small Throne',
];

export interface WayResult {
  lines: string[];
  gems: number;
  gemsLost: number;
}

/**
 * `h` hours for the ways that do things by the clock. `f` is how well fed the
 * warren is, and `keep` puts a good in its store.
 */
export function wayStep(
  state: GameState,
  h: number,
  f: number,
  t: number,
  rand: () => number,
  keep: (res: ResourceId, n: number) => number,
): WayResult {
  const out: WayResult = { lines: [], gems: 0, gemsLost: 0 };
  if (!(h > 0)) return out;
  const feaster = wayElder(state, 'den', 'feast-thrower');
  if (feaster) {
    feaster.clock.feasting = Math.max(0, (feaster.clock.feasting ?? 0) - h);
    if (due(feaster, 'feast', h, W.feastEvery) && state.res.greens >= 1) {
      const eaten = state.res.greens * W.feastGreens;
      state.res.greens -= eaten;
      feaster.clock.feasting = W.feastHours;
      out.lines.push(`${fullName(feaster)} threw a feast. ${n0(eaten)} greens went, and nobody remembers much of it. Word has got around.`);
    }
  }
  const grove = roomFor(state, 'grove');
  const grower = wayElder(state, grove, 'giant-grower');
  if (grower && (grower.clock.giantHours ?? 0) < W.giantDays * 24) {
    grower.clock.giant = (grower.clock.giant ?? 0) + roomOutput(state, grove) * f * h;
    grower.clock.giantHours = (grower.clock.giantHours ?? 0) + h;
    if (grower.clock.giantHours >= W.giantDays * 24)
      out.lines.push(`${fullName(grower)}'s giant mushroom has stopped growing. It's touching the roof. Fell it in the Kobolds tab.`);
  }
  const quarry = roomFor(state, 'quarry');
  const listener = wayElder(state, quarry, 'listener');
  if (listener) {
    listener.clock.gems = (listener.clock.gems ?? 0) + working(state, quarry) * f * h * W.listenGems;
    while (listener.clock.gems >= 1) {
      listener.clock.gems -= 1;
      if (!gemFits(state)) {
        out.gemsLost++;
        continue;
      }
      const g = randomGem(rand);
      if (addGem(state, g.id)) out.gems++;
      if (!listener.clock.heard) {
        listener.clock.heard = 1;
        out.lines.push(`${fullName(listener)} followed the tapping and dug out a gem: ${g.name.toLowerCase()}. Something in the rock tapped back.`);
      }
    }
  }
  const wanderer = wayElder(state, roomFor(state, 'expedition'), 'wanderer');
  if (wanderer) out.lines.push(...wanderStep(state, wanderer, h, t, rand, out));
  const maker = wayElder(state, 'crafter', 'show-off');
  if (maker && working(state, 'crafter') > 0 && due(maker, 'show', h * f, W.showEvery)) {
    if (lairFree(state) < 1 / TUNING.hoardSpace.gemsPerPace)
      out.lines.push(`${fullName(maker)} finished a treasure, but there's no room for it in the lair. They took it apart, crying.`);
    else {
      const worth = Math.round(Math.max(W.showMin, rawHoardValue(state) * W.showShare));
      const name = `${maker.name}'s ${pick(TREASURES, rand)}`;
      state.artifacts.push({ name, worth, foundAt: t });
      state.totalEarned += worth;
      addHistory(maker, t, `Made ${name}, and signed it twice.`);
      out.lines.push(`${fullName(maker)} finished ${name}, worth ${n0(worth)}. It's signed on both sides.`);
    }
  }
  for (const s of state.colonies.sites) {
    const trader = s.colony ? wayElder(state, siteSeat(s.id), 'trader') : undefined;
    if (!trader || !s.colony || !due(trader, 'caravan', h, W.caravanEvery)) continue;
    const res = cargoOf(trader, s.colony.focus);
    const kind = siteKind(s.kind);
    const per = TUNING.colony.perKobold[res as 'greens'] * kind.focus[(res === 'iron' ? 'copper' : res) as 'greens'];
    const load = s.colony.pop * per * W.caravanHours * elderBonus(state, siteSeat(s.id), t) * lineColonies(state);
    const kept = keep(res, load);
    out.lines.push(
      `${fullName(trader)}'s caravan came in from the ${kind.name.toLowerCase()} with ${n0(load)} ${resourceDef(res).name.toLowerCase()}${kept < load - 0.5 ? `, though there was only room for ${n0(kept)}` : ''}.`,
    );
  }
  return out;
}

/** What a Trader's next caravan carries: what the player picked, or the colony's main work. */
export function cargoOf(k: NamedKobold, focus: string): ResourceId {
  return CARGO.find((c) => c === k.pick) ?? CARGO.find((c) => c === focus) ?? 'greens';
}

/** A Wanderer goes off, and comes back with something. */
function wanderStep(state: GameState, k: NamedKobold, h: number, t: number, rand: () => number, out: WayResult): string[] {
  if ((k.clock.away ?? 0) > 0) {
    k.clock.away = Math.max(0, k.clock.away! - h);
    if (k.clock.away > 1e-9) return [];
    k.clock.away = 0;
    const q = rand();
    const back = `${fullName(k)} came home from wandering`;
    if (q < 1 / 3) {
      const found = expeditionOddity(state, t, rand);
      if (found) {
        addHistory(k, t, 'Wandered off, and came back with something odd.');
        return [`${back}, and not alone. ${found}`];
      }
    }
    if (q < 2 / 3) {
      let got = 0;
      for (let i = 0; i < W.wanderGems; i++) {
        if (!gemFits(state)) out.gemsLost++;
        else {
          got++;
          if (addGem(state, randomGem(rand).id)) out.gems++;
        }
      }
      if (got) {
        addHistory(k, t, 'Wandered off, and came back with gems in their cheeks.');
        return [`${back} with ${got} gem${got === 1 ? '' : 's'} in their cheeks.`];
      }
    }
    // a story: the explorers set off after it at once
    state.explore.points += pointsForNext(state) / 2;
    addHistory(k, t, 'Wandered off, and came back with a story nobody believes.');
    return [`${back} with a story nobody believes. The explorers have gone to check, and are halfway to their next find.`];
  }
  if (!due(k, 'home', h, W.wanderEvery)) return [];
  k.clock.away = W.wanderHours;
  return [`${fullName(k)} has wandered off. They took a sandwich. The explorers are managing without them for a day.`];
}

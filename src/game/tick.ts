// Time passing: a tick of game time (production, food, digging, arrivals and
// every system's step) and catching up on time away. Split out of economy.ts so
// the rules (economy.ts and the systems) don't import the loop that runs them.

import { must } from './dice';
import { colonyStep } from './colonies';
import { craftStep, fireStep } from './craft';
import { type ResourceId, RESOURCES, roomDef, ROOMS } from './data';
import { deepRaidStep } from './deep-raids';
import { depthsStep } from './depths';
import { hatchWaiting } from './eggs';
import { dragonStep } from './dragon-step';
import {
  arrivalSeconds,
  assign,
  autoRoom,
  beds,
  chiefRate,
  dig,
  digRate,
  food,
  greensEaten,
  pensGreens,
  roomMult,
  roomOutput,
  shinyRate,
  sizeMilestone,
  store,
} from './economy';
import { inRoom, population, roomFor, roomSize, slotRooms, working } from './rooms';
import { discoveryStep, exploreStep } from './expeditions';
import { kogoatStep } from './kogoat-step';
import { legacyStep } from './legacy';
import { shopStep } from './shop';
import { oilStep } from './light';
import { mishapStep } from './mishaps';
import { namedStep, roomOpen } from './named';
import { offerChiefPerk } from './perks';
import { findPlaces } from './raids';
import { addPoints, addSide, type ResearchDef } from './research';
import { roomsStep } from './room-actions';
import { refineStep } from './shaman';
import { hasWay } from './ways';
import { compost, lend, shamanStep, snackStep, wayStep } from './ways-step';
import { sitesStep } from './sites-step';
import { snailStep } from './snails';
import { emptyRes, type GameState, rng } from './state';
import { STORY_ROOMS, storyStep } from './stories';
import { HOUR, TUNING } from './tuning';

/** Let `seconds` of arrivals happen, while there are beds. Nobody comes before there's a Chief. */
export function arrive(state: GameState, seconds: number): number {
  if (!state.chief || !(seconds > 0)) return 0;
  const free = beds(state) - population(state);
  const every = arrivalSeconds(state);
  if (free <= 0 || !Number.isFinite(every)) {
    state.arrivalProgress = 0;
    return 0;
  }
  state.arrivalProgress += seconds;
  let n = 0;
  while (n < free && state.arrivalProgress >= every) {
    state.arrivalProgress -= every;
    n++;
    state.idle += 1;
    const to = state.newcomer === 'auto' ? autoRoom(state) : state.newcomer;
    if (to !== 'idle') assign(state, to, 1);
  }
  if (n === free) state.arrivalProgress = 0;
  return n;
}

// ---------- time passing ----------

export interface TickResult {
  gained: Record<ResourceId, number>;
  /** Made but lost because a store was full. */
  lost: Record<ResourceId, number>;
  /** Rooms that passed a round size. */
  dug: { room: string; size: number }[];
  learned: string[];
  events: string[];
  died: number;
  found: string[];
  hatched: boolean;
  /** The lowest the food factor went. */
  hungry: number;
  /** Gems from gem veins that went on the hoard, and those left behind because the hoard was full. */
  gems: number;
  gemsLost: number;
  /** Hoard pieces the makers made. */
  pieces: number;
}

export function emptyResult(): TickResult {
  return {
    gained: emptyRes(),
    lost: emptyRes(),
    dug: [],
    learned: [],
    events: [],
    died: 0,
    found: [],
    hatched: false,
    hungry: 1,
    gems: 0,
    gemsLost: 0,
    pieces: 0,
  };
}

const SUBSTEP = 30;

/** Let `seconds` pass. `t` is the epoch ms when this time started. */
export function tick(state: GameState, seconds: number, t = state.lastTick): TickResult {
  const r = emptyResult();
  if (!(seconds > 0)) return r;
  const rand = rng(state);
  let at = t;
  for (let left = seconds; left > 1e-9; left -= SUBSTEP) {
    const dt = Math.min(SUBSTEP, left);
    at += dt * 1000;
    step(state, dt, at, rand, r);
  }
  return r;
}

function keep(state: GameState, r: TickResult, res: ResourceId, made: number): number {
  const before = state.res[res];
  const kept = store(state, res, made);
  // what the Kogoat took isn't on the hoard, but it wasn't lost for want of room either
  r.gained[res] += state.res[res] - before;
  r.lost[res] += made - kept;
  return kept;
}

/** Count what the explorers brought home. */
function bring(state: GameState, n: number, res: ResourceId) {
  if (n > 0) state.explore.brought[res] = (state.explore.brought[res] ?? 0) + n;
}

/** A work story's burst: this many hours of the room's work at once. Returns a note for the line. */
function storyBurst(state: GameState, r: TickResult, room: string, at: number): string {
  const hrs = TUNING.stories.burstHours;
  const def = roomDef(room);
  if (room === 'den') {
    const paces = digRate(state, 'den') * hrs;
    if (!(paces > 0)) return '';
    must(state.rooms.den, 'the den').size += paces;
    return `the den is ${formatAmount(paces)} paces bigger`;
  }
  const out = roomOutput(state, room, at) * hrs;
  if (!(out > 0)) return '';
  if (def?.makes === 'explore') {
    state.explore.points += out;
    return 'the explorers are closer to their next find';
  }
  if (def?.makes === 'research') {
    for (const done of addPoints(state, out)) {
      r.learned.push(done.id);
      r.events.push(done.doneText);
    }
    return 'the lab got ahead on its research';
  }
  if (def?.makes === 'refine') {
    r.events.push(...refineStep(state, out));
    return 'the shamans got ahead on their refining';
  }
  if (def?.makes && RESOURCES.some((x) => x.id === def.makes)) {
    const kept = keep(state, r, def.makes as ResourceId, out);
    return kept >= 1 ? `+${formatAmount(kept)} ${def.makes === 'wood' ? 'mushroom wood' : def.makes}` : '';
  }
  return '';
}

function formatAmount(n: number): string {
  return Math.floor(n).toLocaleString('en-US');
}

function step(state: GameState, dt: number, at: number, rand: () => number, r: TickResult) {
  if (!state.chief) return;
  const h = dt / HOUR;
  snackStep(state);
  const learn = (list: ResearchDef[]) => {
    for (const done of list) {
      r.learned.push(done.id);
      r.events.push(done.doneText);
    }
  };
  const fd = food(state, dt);
  const f = fd.factor;
  if (f < r.hungry) r.hungry = f;
  // fields first: their greens feed everyone this step
  const grown = roomOutput(state, roomFor(state, 'fields'), at) * h;
  compost(state, grown - keep(state, r, 'greens', grown));
  // colonies send home what they make (greens too, so they feed this step)
  r.events.push(
    ...colonyStep(
      state,
      h,
      at,
      (res, n) => keep(state, r, res, n),
      // research colonies add to the warren's research, like the lab
      (points) => {
        for (const done of addPoints(state, points)) {
          r.learned.push(done.id);
          r.events.push(done.doneText);
        }
      },
      // grown kobolds sent home move in like any newcomer, while a bed is free
      () => {
        if (beds(state) - population(state) <= 0) return false;
        state.idle += 1;
        const to = state.newcomer === 'auto' ? autoRoom(state) : state.newcomer;
        if (to !== 'idle') assign(state, to, 1);
        return true;
      },
    ),
  );
  const eaten = (greensEaten(state) + pensGreens(state)) * f * h;
  state.res.greens = Math.max(0, state.res.greens - eaten);
  keep(state, r, 'meat', roomOutput(state, roomFor(state, 'pens'), at) * f * h);
  const cut = roomOutput(state, roomFor(state, 'grove'), at) * f * h;
  lend(state, 'grove', cut, keep(state, r, 'wood', cut), f * h);
  const dug = roomOutput(state, roomFor(state, 'quarry'), at) * f * h;
  lend(state, 'quarry', dug, keep(state, r, 'stone', dug), f * h);
  // a second good from some site rooms (the reed beds' wood, the dwarf mine's iron)
  for (const def of slotRooms(state))
    if (def.also) keep(state, r, def.also.res, working(state, def.id) * def.also.rate * roomMult(state, def.id, at) * f * h);
  keep(state, r, 'copper', chiefRate(state) * h);
  bring(state, keep(state, r, 'copper', shinyRate(state, at) * f * h), 'copper');
  // research
  if (roomOpen(state, 'lab')) {
    const points = roomOutput(state, 'lab', at) * f * h;
    learn(addPoints(state, points));
    learn(addSide(state, points * TUNING.ways.juggleSpeed, hasWay(state, 'lab', 'juggler')));
    const m = mishapStep(state, working(state, 'lab') * f * h, at, rand);
    r.events.push(...m.lines);
    r.died += m.died;
  }
  r.events.push(...shamanStep(state, roomOutput(state, 'shrine', at) * f * h, h, rand));
  const art = craftStep(state, f * h);
  r.pieces += art.pieces;
  r.events.push(...art.lines);
  r.events.push(...fireStep(state, h, at));
  r.events.push(...roomsStep(state, h, f, at, (res, n) => keep(state, r, res, n)));
  r.events.push(...sitesStep(state, h, rand));
  r.events.push(...depthsStep(state));
  const deep = deepRaidStep(state, at, rand);
  r.events.push(...deep.lines);
  r.died += deep.died;
  oilStep(state, h);
  const ex = exploreStep(state, roomOutput(state, roomFor(state, 'expedition'), at) * f * h, at, rand);
  r.events.push(...ex.lines);
  r.found.push(...ex.found);
  // work stories
  for (const kind of STORY_ROOMS) {
    // a site room tells the stories of the starting room it stands in for
    const room = roomFor(state, kind);
    if (!roomOpen(state, room)) continue;
    const hands = room === 'den' ? inRoom(state, room) : working(state, room);
    if (hands > 0) r.events.push(...storyStep(state, room, hands * f * h, at, rand, () => storyBurst(state, r, room, at)));
  }
  const ways = wayStep(state, h, f, at, rand, (res, n) => keep(state, r, res, n));
  r.events.push(...ways.lines);
  r.gems += ways.gems;
  r.gemsLost += ways.gemsLost;
  const mined = discoveryStep(state, f * h, at, rand);
  for (const [res, n] of Object.entries(mined.gained)) bring(state, keep(state, r, res as ResourceId, n ?? 0), res as ResourceId);
  r.events.push(...mined.lines);
  r.died += mined.died;
  r.gems += mined.gems;
  r.gemsLost += mined.gemsLost;
  // digging
  for (const def of ROOMS) {
    const rate = digRate(state, def.id);
    if (rate <= 0 || !roomOpen(state, def.id)) continue;
    const before = roomSize(state, def.id);
    dig(state, def.id, rate * f * h);
    const mark = sizeMilestone(before);
    if (roomSize(state, def.id) >= mark - 1e-6) r.dug.push({ room: def.id, size: mark });
  }
  // the snails grow the rooms they sit in, out of what's above the reserve
  const sn = snailStep(state, h, at, rand);
  r.events.push(...sn.lines);
  for (const g of sn.grown) {
    const mark = sizeMilestone(g.before);
    if (roomSize(state, g.room) >= mark - 1e-6) r.dug.push({ room: g.room, size: mark });
  }
  const d = dragonStep(state, dt, at, rand);
  r.events.push(...d.lines);
  r.died += d.died;
  if (d.hatched) r.hatched = true;
  r.events.push(...namedStep(state, dt, at, rand));
  // eggs brought home with no bed for them hatch as beds come free
  if (hatchWaiting(state) && !state.eggs)
    r.events.push('The last of the waiting eggs hatched. The den is a little quieter, and then a lot louder.');
  const habit = offerChiefPerk(state, at, rand);
  if (habit) r.events.push(habit);
  r.events.push(...kogoatStep(state, at, rand));
  const hum = singingStone(state, f, at);
  if (hum) r.events.push(hum);
  r.events.push(...legacyStep(state, at));
  shopStep(state);
  r.events.push(...findPlaces(state));
}

/** The singing stone, once it has come along, hums when greens run short. */
function singingStone(state: GameState, f: number, at: number): string | null {
  const k = state.legacy.keepsakes;
  if (f >= 1 || !state.oddities['singing-stone'] || !k.came.includes('singing-stone') || at < k.humAt) return null;
  k.humAt = at + TUNING.keepsakes.humHours * HOUR * 1000;
  return 'The singing stone has started humming a worried little tune. The greens are running low.';
}

export function offlineCap(): number {
  return TUNING.offlineCapHours * HOUR;
}

const ADVANCE_STEP = 60;

export interface AdvanceResult extends TickResult {
  arrived: number;
  elapsed: number;
  credited: number;
}

export function emptyAdvance(elapsed: number, credited: number): AdvanceResult {
  return { ...emptyResult(), arrived: 0, elapsed, credited };
}

/**
 * Credit all time since `state.lastTick`, up to the offline cap. Used every
 * tick, so a hidden tab, a sleeping laptop and a closed game all work alike.
 */
export function advanceTo(state: GameState, now: number): AdvanceResult {
  // a clock set back a little: credit nothing and keep the last tick, so setting it forward again doesn't pay the same time twice
  if (now < state.lastTick) {
    // set back a long way (the clock had run fast, or the save came from another computer): count from now rather than stall for hours
    if (state.lastTick - now > TUNING.clockBackMinutes * 60_000) state.lastTick = now;
    return emptyAdvance(0, 0);
  }
  const elapsed = Math.max(0, (now - state.lastTick) / 1000);
  const credited = Math.min(elapsed, offlineCap());
  if (Number.isFinite(now)) state.lastTick = now;
  const out = emptyAdvance(elapsed, credited);
  let at = now - credited * 1000;
  for (let left = credited; left > 0; left -= ADVANCE_STEP) {
    const s = Math.min(ADVANCE_STEP, left);
    mergeResult(out, tick(state, s, at));
    at += s * 1000;
    out.arrived += arrive(state, s);
  }
  return out;
}

export function mergeResult(out: AdvanceResult | TickResult, r: TickResult & { arrived?: number }) {
  for (const res of RESOURCES) {
    out.gained[res.id] += r.gained[res.id];
    out.lost[res.id] += r.lost[res.id];
  }
  out.dug.push(...r.dug);
  out.learned.push(...r.learned);
  out.events.push(...r.events);
  out.died += r.died;
  out.gems += r.gems;
  out.gemsLost += r.gemsLost;
  out.pieces += r.pieces;
  out.found.push(...r.found);
  if (r.hatched) out.hatched = true;
  out.hungry = Math.min(out.hungry, r.hungry);
  if ('arrived' in out && r.arrived !== undefined) out.arrived += r.arrived;
}

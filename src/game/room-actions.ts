// Changing the warren's rooms: building, swapping, each tick's trade and
// training, and rebuilding sub-rooms from a save. Split from rooms.ts, which
// holds the rooms, who's in them and their bonuses (read by the economy).

import { must } from './dice';
import { kindOf, type ResourceId, roomDef, ROOMS } from './data';
import { capacity } from './economy';
import {
  costText,
  crewCap,
  digKey,
  hasDigCrew,
  NEW,
  parentOf,
  pay,
  population,
  refitCost,
  refitting,
  refitWait,
  roomFor,
  roomNeeds,
  roomThe,
  roomUnlocked,
  slotRooms,
  SLOTS,
  subCost,
  subroomIn,
  subRooms,
  subSpace,
  working,
} from './rooms';
import { fullName, roomOpen } from './named';
import { siteDef } from './sites';
import { shuffleSnails } from './snails';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';
import { aRoom, bareRoom } from './words';

/** Why a room can't be built or swapped in, or null. */
export function changeBlocked(state: GameState, to: string, from?: string): string | null {
  const def = roomDef(to);
  if (!def?.slot) return 'No such room.';
  if (state.rooms[to]) return `The warren already has ${aRoom(def.name)}.`;
  if (!roomUnlocked(state, to)) {
    if (def.site) return `Only at ${siteDef(def.site).name.toLowerCase()}.`;
    if (!def.needs) return `${siteDef(state.legacy.site).name} has no ${bareRoom(def.name)}.`;
    return `Not open yet: ${roomNeeds(def)}.`;
  }
  const same = def.kind && roomFor(state, def.kind);
  if (same && same !== from && state.rooms[same]) return `The ${bareRoom(roomDef(same)!.name)} already does that job.`;
  if (from) {
    if (!roomDef(from)?.slot || !state.rooms[from]) return 'No such room to swap.';
    if (refitting(state, from)) return 'That room is still being refitted.';
    if (kindOf(from) === 'fields' && state.legacy.committed > 0)
      return 'The kobolds committed to the grand work need these greens until the send-off.';
  }
  const c = refitCost(state, !!from);
  if (state.res.wood < c.wood || state.res.stone < c.stone) return costText(c);
  return null;
}

/** Dig a new room into a free slot. It starts at the usual size and opens once refitted. Returns a chronicle line, or null. */
export function buildRoom(state: GameState, id: string, t: number): string | null {
  if (changeBlocked(state, id) || !pay(state, false)) return null;
  // its place in line: past the starting rooms, a step deeper for each (sources take steps off when it's dug)
  const deep = Math.max(0, slotRooms(state).length + 1 - SLOTS.start);
  state.rooms[id] = { size: TUNING.roomStart, refit: t + SLOTS.refitHours * HOUR * 1000, ...(deep ? { deep } : {}) };
  shuffleSnails(state);
  const def = roomDef(id)!;
  return `The kobolds started fitting out ${aRoom(def.name)}. It will be ready in ${refitWait()}.`;
}

/**
 * Turn a room into another kind in place. It keeps its size and its crowd,
 * who take up the new job once it's refitted. A named kobold there goes back
 * to the crowd: the seat they held is gone.
 */
export function swapRoom(state: GameState, from: string, to: string, t: number): string | null {
  if (changeBlocked(state, to, from) || !pay(state, true)) return null;
  const old = roomDef(from)!;
  const def = roomDef(to)!;
  const lost = dropSubroom(state, from);
  // it keeps the old room's place, and so its depth
  const was = must(state.rooms[from], `the ${from}`);
  const deep = was.deep;
  state.rooms[to] = { size: was.size, refit: t + SLOTS.refitHours * HOUR * 1000, ...(deep ? { deep } : {}) };
  delete state.rooms[from];
  const crowd = state.crews[from] ?? 0;
  delete state.crews[from];
  // its dig crew goes on digging the same room
  const diggers = state.crews[digKey(from)] ?? 0;
  delete state.crews[digKey(from)];
  if (diggers) state.crews[digKey(to)] = diggers;
  const left: string[] = [];
  state.named = state.named.filter((k) => {
    if (k.room !== from) return true;
    left.push(fullName(k));
    return false;
  });
  // a room with a crew cap (the nursery, the kitchen...) takes only that many; the rest go idle
  const most = crewCap(state, to);
  const into = Math.min(crowd + left.length, most);
  state.crews[to] = into;
  state.idle += crowd + left.length - into;
  delete state.candidates[from];
  if (state.newcomer === from) state.newcomer = to;
  if (state.kogoat.room === from) state.kogoat.room = 'lair';
  shuffleSnails(state);
  const who = left.length ? ` ${left.join(' and ')} went back to the crowd: the ${bareRoom(old.name)} needs no elder now.` : '';
  const gone = lost ? ` The ${lost.toLowerCase()} inside it went too, and its kobolds are idle.` : '';
  return `${roomThe(old.name)} is being refitted as ${aRoom(def.name)}. It will be ready in ${refitWait()}.${who}${gone}`;
}

/** Take out a room's subroom (its parent is going): its kobolds go idle. Returns its name, or null. */
export function dropSubroom(state: GameState, room: string): string | null {
  const sub = subroomIn(state, room);
  if (!sub) return null;
  delete state.rooms[sub.id];
  state.idle += state.crews[sub.id] ?? 0;
  delete state.crews[sub.id];
  for (const k of state.named) if (k.room === sub.id) k.room = 'idle';
  delete state.candidates[sub.id];
  if (state.newcomer === sub.id) state.newcomer = 'auto';
  if (state.kogoat.room === sub.id) state.kogoat.room = 'lair';
  return sub.name;
}

/**
 * After loading a save. Rooms that were full rooms before subrooms (a size of
 * their own) become subrooms in their parent: their slot is freed and their
 * crew moves with them. With no parent to sit in, or a parent already holding
 * one (the Depths' den keeps its brood room), the room is refunded and its
 * kobolds go idle. The Depths' brood room took a slot, so the rooms dug after
 * it sit a step shallower. Then every subroom's crew is cut to its spots.
 */
export function loadSubrooms(state: GameState) {
  const subs = ROOMS.filter((r) => r.parent && state.rooms[r.id]).sort((a, b) => Number(b.id === 'brood') - Number(a.id === 'brood'));
  for (const def of subs) {
    const r = state.rooms[def.id];
    if (!r || !(r.size > 0)) continue;
    if (def.id === 'brood')
      for (const o of Object.values(state.rooms)) {
        if (!o.deep) continue;
        if (o.deep > 1) o.deep -= 1;
        else delete o.deep;
      }
    const parent = parentOf(state, def.id);
    const taken = subRooms(state).some((x) => x.id !== def.id && parentOf(state, x.id) === parent && !((state.rooms[x.id]?.size ?? 0) > 0));
    if (!roomOpen(state, parent) || taken) {
      const c = subCost();
      state.res.wood += c.wood;
      state.res.stone += c.stone;
      delete state.rooms[def.id];
      state.idle += state.crews[def.id] ?? 0;
      delete state.crews[def.id];
      for (const k of state.named) if (k.room === def.id) k.room = 'idle';
      if (state.newcomer === def.id) state.newcomer = 'auto';
      continue;
    }
    state.rooms[def.id] = r.refit ? { size: 0, refit: r.refit } : { size: 0 };
  }
  for (const def of subRooms(state)) {
    const most = Math.min(crewCap(state, def.id), subSpace(state, parentOf(state, def.id)));
    const n = state.crews[def.id] ?? 0;
    if (n > most) {
      state.idle += n - most;
      state.crews[def.id] = most;
    }
  }
  // dig crews of rooms that can't have one go idle
  for (const key of Object.keys(state.crews))
    if (key.startsWith('dig:') && !hasDigCrew(state, key.slice(4))) {
      state.idle += state.crews[key] ?? 0;
      delete state.crews[key];
    }
}

/** The trading post's swap, defaulting to stone for wood. */
export function tradeOf(state: GameState): { from: ResourceId; to: ResourceId } {
  return state.rooms['trading-post']?.trade ?? { from: 'stone', to: 'wood' };
}

/** Goods the traders buy an hour at full pace (each costs `ratio` of the surplus). */
export function tradeRate(state: GameState): number {
  return working(state, 'trading-post') * NEW.trade.perHour;
}

/** Kobolds the pit trains an hour at full pace. */
export function trainRate(state: GameState): number {
  return working(state, 'training-pit') / NEW.trainHours;
}

/**
 * `h` hours of the new rooms' work (slowed by food, `f`): refits finishing,
 * the traders and the training pit. `keep` stores a good
 * and returns how much fit.
 */
export function roomsStep(state: GameState, h: number, f: number, at: number, keep: (res: ResourceId, n: number) => number): string[] {
  const out: string[] = [];
  // a big enough warren starts laying eggs of its own: the nursery can be built (T, 9 Dec)
  if (!state.clutch && population(state) >= TUNING.newRooms.clutchAt) {
    state.clutch = true;
    out.push(
      'Some of the kobolds who wandered in have settled long enough to lay eggs. There is a clutch in the den. A nursery can be built in it now.',
    );
  }
  for (const def of [...slotRooms(state), ...subRooms(state)]) {
    const r = state.rooms[def.id];
    if (r?.refit && at >= r.refit) {
      delete r.refit;
      out.push(`The ${bareRoom(def.name)} is ready. The ${def.worker}s have started work.`);
    }
  }
  // the traders
  if (state.rooms['trading-post'] && !refitting(state, 'trading-post')) {
    const { from, to } = tradeOf(state);
    const want = Math.min(tradeRate(state) * f * h, state.res[from] / NEW.trade.ratio, Math.max(0, capacity(state, to) - state.res[to]));
    if (want > 0) {
      const got = keep(to, want);
      state.res[from] = Math.max(0, state.res[from] - got * NEW.trade.ratio);
    }
  }
  // the training pit: never more trained than there are kobolds at home
  state.trained = Math.min(state.trained + trainRate(state) * f * h, Math.max(0, population(state) - (state.dragon.raid?.sent ?? 0)));
  return out;
}

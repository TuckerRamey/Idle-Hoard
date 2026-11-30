// Named kobolds and elders. Something memorable gives a kobold a name. There
// are only as many names as elder seats, and every named kobold holds a seat
// of their own: one per room, never two in the same room. A named kobold works
// their room like anyone else and adds funny lines to the chronicle, and once
// they've worked long enough they become its elder. Elders make their room
// work better, more the longer they hold a seat. Named kobolds stay at home,
// so they never die.

import { KOBOLD_NAMES } from './chief';
import { ROOMS, roomDef } from './data';
import { mult, unlocked } from './research';
import type { GameState, NamedKobold } from './state';
import { TUNING } from './tuning';
import { offerPerk, perkCount } from './perks';
import { isSiteSeat, siteSeat, wardenTitle } from './colonies';

export const HAT_COUNT = 6;
export const HISTORY_MAX = 30;
export const CRAFTER = 'crafter';

/** Is a room open to work in? */
export function roomOpen(state: GameState, roomId: string): boolean {
  const def = roomDef(roomId);
  if (!def) return false;
  return !def.requires || state.research.done.includes(def.requires);
}

/** Every elder's seat open right now: one per open room that has one, plus the crafter's. */
export function seats(state: GameState): string[] {
  const out = ROOMS.filter((r) => r.seat && roomOpen(state, r.id)).map((r) => r.id);
  if (unlocked(state, 'crafter')) out.push(CRAFTER);
  for (const s of state.colonies.sites) out.push(siteSeat(s.id));
  return out;
}

export function seatName(seat: string, state?: GameState): string {
  if (isSiteSeat(seat)) return state ? wardenTitle(state, seat) : 'Warden';
  return seat === CRAFTER ? 'Crafting elder' : `Elder of the ${roomDef(seat)?.name.toLowerCase() ?? seat}`;
}

export function elderOf(state: GameState, seat: string): NamedKobold | undefined {
  return state.named.find((k) => k.elderSince !== null && k.room === seat);
}

/** Who holds `seat` (elder or not yet), if anyone. */
export function holderOf(state: GameState, seat: string): NamedKobold | undefined {
  return state.named.find((k) => k.room === seat);
}

/** Seats nobody holds yet, in seat order. */
export function emptySeats(state: GameState): string[] {
  return seats(state).filter((x) => !holderOf(state, x));
}

/** Seats that make their holder an elder at once (no room to work first). */
function instantSeat(seat: string): boolean {
  return seat === CRAFTER || isSiteSeat(seat);
}

/**
 * Put `k` in `seat`. An elder stays an elder and keeps the tricks they've
 * earned, but tricks suit a seat, so they pick them again for the new one.
 */
function sit(state: GameState, k: NamedKobold, seat: string, t: number) {
  const was = k.room;
  if (k.elderSince !== null && was !== seat) {
    addHistory(k, t, `Left the seat as ${seatName(was, state).toLowerCase()}.`);
    k.perks = [];
    k.offer = [];
  }
  k.room = seat;
  if (instantSeat(seat) && k.elderSince === null) k.elderSince = t;
  if (k.elderSince !== null) addHistory(k, t, `Took the seat as ${seatName(seat, state).toLowerCase()}.`);
}

export function namedIn(state: GameState, room: string): NamedKobold[] {
  return state.named.filter((k) => k.room === room);
}

/** Can someone new get a name? Only while there are more seats than names. */
export function canName(state: GameState): boolean {
  return state.named.length < seats(state).length;
}

/** How much better an elder makes their room (1 = no elder). */
export function elderBonus(state: GameState, seat: string, now: number): number {
  const k = elderOf(state, seat);
  if (!k || k.elderSince === null) return 1;
  void now;
  const b = TUNING.elderBase + TUNING.perk.taskmaster * perkCount(state, seat, 'taskmaster');
  return 1 + b * mult(state, 'elder');
}

export function addHistory(k: NamedKobold, t: number, text: string) {
  k.history.push({ t, text });
  if (k.history.length > HISTORY_MAX) k.history.splice(0, k.history.length - HISTORY_MAX);
}

export function fullName(k: NamedKobold): string {
  return k.title ? `${k.name} ${k.title}` : k.name;
}

function pick<T>(xs: T[], rand: () => number): T {
  return xs[Math.floor(rand() * xs.length) % xs.length];
}

function freshName(state: GameState, rand: () => number): string {
  const used = new Set([state.chief?.name, ...state.named.map((k) => k.name)]);
  const free = KOBOLD_NAMES.filter((n) => !used.has(n));
  return free.length ? pick(free, rand) : `${pick(KOBOLD_NAMES, rand)} ${state.nextNamedId}`;
}

/**
 * A crowd kobold in `room` (or idle, if room is 'idle') gets a name. They
 * leave the crowd and keep working the same room. Null if there's no room
 * for another name, or nobody there.
 */
export function nameKobold(state: GameState, room: string, title: string, story: string, t: number, rand: () => number): NamedKobold | null {
  if (!canName(state)) return null;
  // one named kobold per seat: a room whose seat is held names nobody new
  if (roomDef(room)?.seat && holderOf(state, room)) return null;
  if (room === 'idle') {
    if (state.idle < 1) return null;
    state.idle -= 1;
  } else {
    if ((state.crews[room] ?? 0) < 1) return null;
    state.crews[room] -= 1;
  }
  // from a room with no seat (or idle), they go to the first free seat
  const seat = seats(state).includes(room) && !holderOf(state, room) ? room : (emptySeats(state)[0] ?? room);
  const k: NamedKobold = {
    id: state.nextNamedId++,
    name: freshName(state, rand),
    title,
    room: seat,
    hours: 0,
    elderSince: null,
    look: Math.floor(rand() * HAT_COUNT) % HAT_COUNT,
    traits: [],
    history: [],
    perks: [],
    offer: [],
  };
  if (story) addHistory(k, t, story);
  state.named.push(k);
  if (instantSeat(seat)) {
    k.elderSince = t;
    addHistory(k, t, `Took the seat as ${seatName(seat, state).toLowerCase()}.`);
  } else if (seat !== room) addHistory(k, t, `Went to work the ${roomDef(seat)?.name.toLowerCase() ?? seat}, where nobody held the seat.`);
  return k;
}

/**
 * Someone memorable in `room`: a crowd kobold there gets a name if there's
 * room for one, otherwise a named kobold (from that room first) gets the
 * story. `fresh` says which. The caller writes the history line.
 */
export function nameOrCredit(state: GameState, room: string, title: string, t: number, rand: () => number): { k: NamedKobold; fresh: boolean } | null {
  const k = nameKobold(state, room, title, '', t, rand);
  if (k) return { k, fresh: true };
  const same = namedIn(state, room);
  const pool = same.length ? same : state.named;
  return pool.length ? { k: pick(pool, rand), fresh: false } : null;
}

/**
 * Move a named kobold to another seat. If someone already holds it, the two
 * swap. Elders stay elders and pick their tricks again for the new seat.
 */
export function moveNamed(state: GameState, id: number, seat: string, t: number): boolean {
  const k = state.named.find((x) => x.id === id);
  if (!k || k.room === seat || !seats(state).includes(seat)) return false;
  const other = holderOf(state, seat);
  const from = k.room;
  sit(state, k, seat, t);
  if (other) sit(state, other, from, t);
  return true;
}

/**
 * Make sure every named kobold holds a seat of their own: anyone sharing a
 * room (or idle, or in a room that closed) goes to a free seat. Elders and the
 * longest-serving keep theirs. Old saves could have several in one room.
 */
export function settleNamed(state: GameState, t: number) {
  const open = new Set(seats(state));
  const order = [...state.named].sort((a, b) => (b.elderSince !== null ? 1 : 0) - (a.elderSince !== null ? 1 : 0) || b.hours - a.hours);
  const homeless: NamedKobold[] = [];
  for (const k of order) {
    if (open.has(k.room)) open.delete(k.room);
    else homeless.push(k);
  }
  for (const k of homeless) {
    const seat = [...open][0];
    if (!seat) break;
    open.delete(seat);
    if (k.elderSince !== null) {
      // they held a seat that's gone; they'll be elder in the new one
      k.perks = [];
      k.offer = [];
    }
    k.room = seat;
    if (instantSeat(seat) && k.elderSince === null) k.elderSince = t;
    addHistory(k, t, k.elderSince !== null ? `Took the seat as ${seatName(seat, state).toLowerCase()}.` : `Went to work the ${roomDef(seat)?.name.toLowerCase() ?? seat}, where nobody held the seat.`);
  }
}

function needsSettling(state: GameState): boolean {
  const open = seats(state);
  const seen = new Set<string>();
  for (const k of state.named) {
    if (seen.has(k.room) || !open.includes(k.room)) return true;
    seen.add(k.room);
  }
  return false;
}

/**
 * Time passing for named kobolds: hours worked, and anyone who has worked
 * long enough becomes the elder of the room they hold the seat in.
 */
export function namedStep(state: GameState, dt: number, t: number, rand: () => number = Math.random): string[] {
  const lines: string[] = [];
  if (needsSettling(state)) settleNamed(state, t);
  for (const k of state.named) {
    if (k.room === 'idle') continue;
    k.hours += dt / 3600;
    if (k.elderSince !== null || k.room === CRAFTER || !roomOpen(state, k.room)) continue;
    const def = roomDef(k.room);
    if (!def?.seat || k.hours < TUNING.elderHours || elderOf(state, k.room)) continue;
    k.elderSince = t;
    addHistory(k, t, `Became ${seatName(k.room, state).toLowerCase()}.`);
    lines.push(`${fullName(k)} has worked the ${def.name.toLowerCase()} so long the others look to them now. They are its elder.`);
  }
  for (const k of state.named) if (offerPerk(k, t, rand)) lines.push(`${fullName(k)} has learned a new trick as ${seatName(k.room, state).toLowerCase()}. Pick one in the Kobolds tab.`);
  return lines;
}

// Named kobolds and elders. Every elder seat holds at most one named kobold.
// A room's seat is filled by its own work stories: while it's empty, a story
// there names a kobold in the room, so a busy room fills it sooner. Once
// they've worked there long enough they become its elder, and the room works
// better, more the longer they hold it. Named kobolds never move rooms. The
// crafting bench and colony wardens have no crowd of their own, so crowd
// kobolds ask to be appointed and the player picks one. Any elder can be sent
// back to the crowd to make way for someone new. Named kobolds stay at home,
// so they never die.

import { bareRoom } from './words';
import { KOBOLD_NAMES } from './chief';
import { ROOMS, roomDef } from './data';
import { mult, unlocked } from './research';
import type { GameState, NamedKobold } from './state';
import { TUNING } from './tuning';
import { offerPerk, perkCount, perksForSeat } from './perks';
import { isSiteSeat, siteSeat, wardenTitle } from './colony-sites';
import { perkCap } from './forms';

export const HAT_COUNT = 6;
export const HISTORY_MAX = 30;
export const CRAFTER = 'crafter';

/** Is a room open to work in? */
export function roomOpen(state: GameState, roomId: string): boolean {
  const def = roomDef(roomId);
  if (!def) return false;
  // work rooms are open while the warren holds them (plan 2b)
  if (def.slot || def.parent) return !!state.rooms[roomId];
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
  return seat === CRAFTER ? 'Crafting elder' : `Elder of the ${bareRoom(roomDef(seat)?.name ?? seat)}`;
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

/** Seats with no room of their own: filled by appointing someone who asks. */
export function appointedSeat(seat: string): boolean {
  return seat === CRAFTER || isSiteSeat(seat);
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

function usedNames(state: GameState): Set<string | undefined> {
  return new Set([
    state.chief?.name,
    ...state.named.map((k) => k.name),
    ...Object.values(state.candidates)
      .flat()
      .map((c) => c.name),
  ]);
}

function newName(state: GameState, rand: () => number): string {
  const used = usedNames(state);
  const free = KOBOLD_NAMES.filter((n) => !used.has(n));
  return free.length ? pick(free, rand) : `${pick(KOBOLD_NAMES, rand)} ${state.nextNamedId}`;
}

export function newKobold(state: GameState, name: string, title: string, room: string, look: number): NamedKobold {
  const k: NamedKobold = {
    id: state.nextNamedId++,
    name,
    title,
    room,
    hours: 0,
    elderSince: null,
    look,
    traits: [],
    history: [],
    perks: [],
    offer: [],
  };
  state.named.push(k);
  return k;
}

/**
 * A crowd kobold in `room` gets a name. They leave the crowd and keep working
 * the same room. Null unless the room has a seat nobody holds, and someone
 * there to name.
 */
export function nameKobold(
  state: GameState,
  room: string,
  title: string,
  story: string,
  t: number,
  rand: () => number,
): NamedKobold | null {
  if (!canName(state) || !roomDef(room)?.seat || !roomOpen(state, room) || holderOf(state, room)) return null;
  if ((state.crews[room] ?? 0) < 1) return null;
  state.crews[room] -= 1;
  const k = newKobold(state, newName(state, rand), title, room, Math.floor(rand() * HAT_COUNT) % HAT_COUNT);
  if (story) addHistory(k, t, story);
  return k;
}

/**
 * Send an elder back to the crowd. Their name, tricks and history go with
 * them, and the seat opens for someone new. Returns the chronicle line.
 */
export function demote(state: GameState, id: number): string | null {
  const i = state.named.findIndex((x) => x.id === id);
  const k = state.named[i];
  if (!k || k.elderSince === null) return null;
  const title = seatName(k.room, state).toLowerCase();
  state.named.splice(i, 1);
  if (roomDef(k.room)) state.crews[k.room] = (state.crews[k.room] ?? 0) + 1;
  else state.idle += 1;
  return `${fullName(k)} stepped down as ${title} and went back to the crowd.`;
}

/** Where a candidate comes from when appointed: an idle kobold, else one from the biggest crew. */
function takeFromCrowd(state: GameState): boolean {
  if (state.idle >= 1) {
    state.idle -= 1;
    return true;
  }
  let best = '';
  for (const [room, n] of Object.entries(state.crews)) if (n >= 1 && (!best || n > state.crews[best])) best = room;
  if (!best) return false;
  state.crews[best] -= 1;
  return true;
}

/** Appoint one of the kobolds asking for `seat`. The others go back to the crowd. */
export function appoint(state: GameState, seat: string, index: number, t: number): NamedKobold | null {
  const c = state.candidates[seat]?.[index];
  if (!c || !appointedSeat(seat) || !seats(state).includes(seat) || holderOf(state, seat) || !canName(state)) return null;
  if (!takeFromCrowd(state)) return null;
  delete state.candidates[seat];
  const k = newKobold(state, c.name, '', seat, c.look);
  k.elderSince = t;
  k.perks = [c.perk];
  addHistory(k, t, `Asked to be ${seatName(seat, state).toLowerCase()}, and got it.`);
  return k;
}

/** While a bench or warden's seat is empty, crowd kobolds come forward to ask for it. */
function candidateStep(state: GameState, dt: number, rand: () => number): string[] {
  const lines: string[] = [];
  const open = seats(state);
  for (const seat of Object.keys(state.candidates)) if (!open.includes(seat) || holderOf(state, seat)) delete state.candidates[seat];
  const crowd = state.idle + Object.values(state.crews).reduce((a, b) => a + b, 0);
  if (crowd < 1 || !canName(state)) return lines;
  const chance = 1 - Math.exp(-dt / (TUNING.candidateHours * 3600));
  for (const seat of open) {
    if (!appointedSeat(seat) || holderOf(state, seat)) continue;
    const list = (state.candidates[seat] ??= []);
    if (list.length >= TUNING.candidatesMax || rand() >= chance) continue;
    const pool = perksForSeat(seat);
    if (!pool.length) continue;
    const name = newName(state, rand);
    list.push({ name, perk: pick(pool, rand).id, look: Math.floor(rand() * HAT_COUNT) % HAT_COUNT });
    lines.push(`${name} has asked to be ${seatName(seat, state).toLowerCase()}. Pick someone in the Kobolds tab.`);
  }
  return lines;
}

/**
 * Time passing for named kobolds: hours worked, and anyone who has worked
 * long enough becomes the elder of their room. Kobolds ask for empty
 * benches and wardens' seats.
 */
export function namedStep(state: GameState, dt: number, t: number, rand: () => number = Math.random): string[] {
  const lines: string[] = [];
  for (const k of state.named) {
    if (k.room === 'idle') continue;
    k.hours += dt / 3600;
    if (k.elderSince !== null || appointedSeat(k.room) || !roomOpen(state, k.room)) continue;
    const def = roomDef(k.room);
    if (!def?.seat || k.hours < TUNING.elderHours || elderOf(state, k.room)) continue;
    k.elderSince = t;
    addHistory(k, t, `Became ${seatName(k.room, state).toLowerCase()}.`);
    lines.push(`${fullName(k)} has worked the ${bareRoom(def.name)} so long the others look to them now. They are its elder.`);
  }
  lines.push(...candidateStep(state, dt, rand));
  const cap = perkCap(state);
  for (const k of state.named)
    if (offerPerk(k, t, rand, cap))
      lines.push(`${fullName(k)} has learned a new trick as ${seatName(k.room, state).toLowerCase()}. Pick one in the Kobolds tab.`);
  return lines;
}

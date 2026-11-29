// Named kobolds and elders. Something memorable gives a kobold a name. A named
// kobold works their room like anyone else and adds funny lines to the
// chronicle, and once they've worked there long enough they become the room's
// elder, if the seat is free. Elders make their room work better, more the
// longer they hold the seat. There are only as many names as seats, so every
// named kobold matters. Named kobolds stay at home, so they never die.

import { KOBOLD_NAMES } from './chief';
import { ROOMS, roomDef } from './data';
import { mult, unlocked } from './research';
import type { GameState, NamedKobold } from './state';
import { TUNING } from './tuning';
import { offerPerk, perkCount } from './perks';
import { isSiteSeat, siteOf, siteSeat, wardenTitle } from './colonies';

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
  if (room === 'idle') {
    if (state.idle < 1) return null;
    state.idle -= 1;
  } else {
    if ((state.crews[room] ?? 0) < 1) return null;
    state.crews[room] -= 1;
  }
  const k: NamedKobold = {
    id: state.nextNamedId++,
    name: freshName(state, rand),
    title,
    room,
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

/** Move a named kobold to another room (or idle). An elder gives up their seat. */
export function moveNamed(state: GameState, id: number, room: string, t: number): boolean {
  const k = state.named.find((x) => x.id === id);
  if (!k || k.room === room) return false;
  const site = isSiteSeat(room);
  if (room !== 'idle' && room !== CRAFTER && !site && (!roomOpen(state, room) || !roomDef(room)?.seat)) return false;
  if (room === CRAFTER && (!unlocked(state, 'crafter') || elderOf(state, CRAFTER))) return false;
  if (site && (!siteOf(state, room) || elderOf(state, room))) return false;
  if (k.elderSince !== null) addHistory(k, t, `Gave up the seat as ${seatName(k.room, state).toLowerCase()}.`);
  k.elderSince = null;
  k.perks = [];
  k.offer = [];
  k.room = room;
  if (room === CRAFTER || site) {
    k.elderSince = t;
    addHistory(k, t, `Took the seat as ${seatName(room, state).toLowerCase()}.`);
  }
  return true;
}

/**
 * Time passing for named kobolds: hours worked, and anyone who has worked
 * their room long enough takes its seat if it's free. The crafter's seat is
 * filled by the longest-serving named kobold not already an elder.
 */
export function namedStep(state: GameState, dt: number, t: number, rand: () => number = Math.random): string[] {
  const lines: string[] = [];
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
  if (unlocked(state, 'crafter') && !elderOf(state, CRAFTER)) {
    const free = state.named.filter((k) => k.elderSince === null && k.hours >= TUNING.elderHours).sort((a, b) => b.hours - a.hours)[0];
    if (free) {
      free.room = CRAFTER;
      free.elderSince = t;
      addHistory(free, t, 'Took the seat as crafting elder.');
      lines.push(`${fullName(free)} took the seat at the crafting bench. They have opinions about iron.`);
    }
  }
  for (const k of state.named) if (offerPerk(k, t, rand)) lines.push(`${fullName(k)} has learned a new trick as ${seatName(k.room, state).toLowerCase()}. Pick one in the Kobolds tab.`);
  return lines;
}

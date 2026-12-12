// Room slots (plan 2b). The lair, den, lab and shaman circle are always
// there. Every other room holds one of the warren's work-room slots: 5 to
// start, more from Wide halls and the dwarf masons, up to 8. Each kind of room
// can be held once. A free slot can take a new room, and any room can be
// swapped for another kind in place: it keeps its size and its kobolds, costs
// a refit, and doesn't work until the refit is done. The rooms that open
// later are here too: what each one's workers do. Most of them are
// subrooms now (T, 6 Dec): see the subrooms section below.

import { kindOf, placeName, ROOMS, roomDef, targetDef, type ResourceId, type RoomDef } from './data';
import { aRoom, bareRoom } from './words';
import { capacity, crewCap, population, subSpace, working } from './economy';
import { fullName, roomOpen } from './named';
import { researchDef, unlocked } from './research';
import { shuffleSnails } from './snails';
import { siteDef } from './sites';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';
import { workActive } from './works';
import { bandOf, depthRooms } from './depths';

/** What the trading post can swap. Metals stay on the hoard. */
export const TRADE_GOODS: ResourceId[] = ['wood', 'stone', 'greens', 'meat', 'iron'];

const SLOTS = TUNING.slots;
const NEW = TUNING.newRooms;

/** The warren's work rooms, in the order they're listed. */
export function slotRooms(state: GameState): RoomDef[] {
  // a site room sits where the starting room it stands in for would
  return ROOMS.filter((r) => r.slot && state.rooms[r.id]).sort((a, b) => ORDER.get(kindOf(a.id))! - ORDER.get(kindOf(b.id))!);
}

const ORDER = new Map(ROOMS.map((r, i) => [r.id, i]));

/** Where each extra slot comes from, for the Rooms tab. */
export function slotSources(state: GameState): string[] {
  const out: string[] = [];
  if (unlocked(state, 'wide-halls')) out.push('Wide halls');
  if ((state.dragon.wins['dwarf-hold'] ?? 0) > 0) out.push('the dwarf masons');
  if (workActive(state, 'tunnel')) out.push('the long tunnel');
  return out;
}

/** Work rooms the warren can hold before they go deeper: the starting ones, plus one for each source. There's no cap past it. */
export function slotCount(state: GameState): number {
  return SLOTS.start + slotSources(state).length;
}

/** Shallow places left before the next room goes deeper. */
export function freeSlots(state: GameState): number {
  return Math.max(0, slotCount(state) - slotRooms(state).length);
}

/** Steps deeper a room sits: what it was dug as, less one for each source of shallow room. */
export function roomDepth(state: GameState, id: string): number {
  return Math.max(0, (state.rooms[id]?.deep ?? 0) - slotSources(state).length);
}

/** The steps deeper the next new room would be. */
export function nextDepth(state: GameState): number {
  return Math.max(0, slotRooms(state).length + 1 - slotCount(state));
}

/** Digging in a room costs this many times as much for how deep it sits (1 for a shallow room). */
export function deepDigMult(state: GameState, id: string): number {
  return SLOTS.deepDig ** roomDepth(state, id);
}

/**
 * The warren's room of a starting kind: the room itself, or the site room
 * standing in for it (the ash garden for the moss fields). If it has
 * neither, the kind's own id, which isn't open.
 */
export function roomFor(state: GameState, kind: string): string {
  if (state.rooms[kind]) return kind;
  for (const id in state.rooms) if (roomDef(id)?.kind === kind) return id;
  return kind;
}

/** Can this kind of room (or subroom) be built or swapped in this run? */
export function roomUnlocked(state: GameState, id: string): boolean {
  const def = roomDef(id);
  if (!def?.slot && !def?.parent) return false;
  // site rooms only on their site, and a site has no starting room its own rooms stand in for
  // a band room only in its band
  if (def.band !== undefined && (state.legacy.site !== 'depths' || bandOf(state.legacy.depth) !== def.band)) return false;
  if (def.site) return state.legacy.site === def.site || !!def.alsoAt?.includes(state.legacy.site);
  if (siteDef(state.legacy.site).rooms.some((r) => roomDef(r)?.kind === id)) return false;
  const n = def.needs;
  if (!n) return true;
  if (n.research && !n.research.every((x) => state.research.done.includes(x))) return false;
  if (n.win && !((state.dragon.wins[n.win] ?? 0) > 0)) return false;
  return true;
}

/** Kinds of room the warren could add or swap in: unlocked and not already held. */
export function roomChoices(state: GameState): RoomDef[] {
  return ROOMS.filter((r) => r.slot && !state.rooms[r.id] && roomUnlocked(state, r.id));
}

/** What still has to happen before a kind of room opens, for the build list: "win against the wizard's tower", "Bunk beds and Storytelling". */
export function roomNeeds(def: RoomDef): string {
  const n = def.needs;
  if (!n) return '';
  if (n.win) {
    const t = targetDef(n.win);
    return `win against the ${t ? placeName(t) : n.win.replace(/-/g, ' ')}`;
  }
  const names = (n.research ?? []).map((id) => researchDef(id)?.name ?? id);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
}

/** "It takes 12,000 mushroom wood and 8,000 stone." */
function costText(c: { wood: number; stone: number }): string {
  return `It takes ${c.wood.toLocaleString('en-US')} mushroom wood and ${c.stone.toLocaleString('en-US')} stone.`;
}

/** "The archive", "The ash pits", "The watch": a room's name to start a sentence. */
function roomThe(name: string): string {
  const n = name.toLowerCase().replace(/^the /, '');
  return `The ${n}`;
}

/** Is a room still being refitted (new or swapped)? It doesn't work, and its kobolds wait. */
export function refitting(state: GameState, id: string): boolean {
  return (state.rooms[id]?.refit ?? 0) > 0;
}

/** How long a refit takes, in words. */
export function refitWait(): string {
  const h = SLOTS.refitHours;
  return h === 1 ? 'an hour' : `${h} hours`;
}

/**
 * What fitting out costs: a new room ×deepRefit for each step deeper it goes;
 * a swap, which reuses a room already dug, the plain refit.
 */
export function refitCost(state?: GameState, swap = false): { wood: number; stone: number } {
  const k = state && !swap ? SLOTS.deepRefit ** nextDepth(state) : 1;
  return { wood: Math.round(SLOTS.refit.wood * k), stone: Math.round(SLOTS.refit.stone * k) };
}

function pay(state: GameState, swap: boolean): boolean {
  const c = refitCost(state, swap);
  if (state.res.wood < c.wood || state.res.stone < c.stone) return false;
  state.res.wood -= c.wood;
  state.res.stone -= c.stone;
  return true;
}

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
  const deep = state.rooms[from].deep;
  state.rooms[to] = { size: state.rooms[from].size, refit: t + SLOTS.refitHours * HOUR * 1000, ...(deep ? { deep } : {}) };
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

/** Settle a new warren on a site: its five starting rooms, the greens room at the moss fields' starting size. */
export function settle(state: GameState, site: string) {
  state.legacy.site = site;
  for (const def of ROOMS) if (def.slot) delete state.rooms[def.id];
  // subrooms go with the work rooms they sat in; the Depths' den holds the brood room, so its nursery goes too
  for (const def of ROOMS)
    if (def.parent && (!FIXED_PARENTS.has(def.parent) || (site === 'depths' && def.parent === 'den'))) delete state.rooms[def.id];
  const ids = site === 'depths' ? depthRooms(state.legacy.depth) : siteDef(site).rooms;
  for (const id of ids)
    state.rooms[id] = roomDef(id)?.parent ? { size: 0 } : { size: kindOf(id) === 'fields' ? TUNING.fieldsStart : TUNING.roomStart };
}

/** Rooms that are always there: their subrooms stay when the work rooms are dug fresh. */
const FIXED_PARENTS = new Set(['den', 'lab', 'shrine']);

// ---------- subrooms (T, 6 Dec) ----------
// A subroom is built inside another room and takes no slot. Its kobolds use
// the parent's working spots (the den's space, for the nursery and the brood
// room), its own crew cap still holds, and the parent's spare kobolds dig the
// whole room. One per parent. It goes if the parent is swapped out.

/** The subrooms the warren holds. */
export function subRooms(state: GameState): RoomDef[] {
  return ROOMS.filter((r) => r.parent && state.rooms[r.id]);
}

/** The room a subroom sits in (the site room standing in for its parent's kind, if that's what the warren has). */
export function parentOf(state: GameState, id: string): string {
  const p = roomDef(id)?.parent;
  return p ? roomFor(state, p) : '';
}

/** The subroom a room holds, or undefined. */
export function subroomIn(state: GameState, room: string): RoomDef | undefined {
  return subRooms(state).find((r) => parentOf(state, r.id) === room);
}

/** Subrooms that could be built in this room now: unlocked and not already held. */
export function subChoices(state: GameState, room: string): RoomDef[] {
  return ROOMS.filter((r) => r.parent && !state.rooms[r.id] && parentOf(state, r.id) === room && roomUnlocked(state, r.id));
}

/** What a subroom costs: the plain fit-out, however deep its parent sits. */
export function subCost(): { wood: number; stone: number } {
  return refitCost(undefined, true);
}

/** Why a subroom can't be built, or null. */
export function subBlocked(state: GameState, id: string): string | null {
  const def = roomDef(id);
  if (!def?.parent) return 'No such room.';
  if (state.rooms[id]) return `The warren already has ${aRoom(def.name)}.`;
  const parent = parentOf(state, id);
  if (!roomOpen(state, parent)) return `It needs ${aRoom(roomDef(parent)?.name ?? parent)} to sit in.`;
  if (!roomUnlocked(state, id)) return `Not open yet: ${roomNeeds(def)}.`;
  const other = subroomIn(state, parent);
  if (other) return `${roomThe(roomDef(parent)!.name)} already holds ${aRoom(other.name)}.`;
  const c = subCost();
  if (state.res.wood < c.wood || state.res.stone < c.stone) return costText(c);
  return null;
}

/** Build a subroom in its parent. It opens once fitted out; the parent works on meanwhile. Returns a chronicle line, or null. */
export function buildSubroom(state: GameState, id: string, t: number): string | null {
  if (subBlocked(state, id) || !pay(state, true)) return null;
  state.rooms[id] = { size: 0, refit: t + SLOTS.refitHours * HOUR * 1000 };
  const def = roomDef(id)!;
  return `The kobolds started fitting out ${aRoom(def.name)} in the ${bareRoom(roomDef(parentOf(state, id))!.name)}. It will be ready in ${refitWait()}.`;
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
    if (!(r.size > 0)) continue;
    if (def.id === 'brood')
      for (const id in state.rooms) {
        const o = state.rooms[id];
        if (!o.deep) continue;
        if (o.deep > 1) o.deep -= 1;
        else delete o.deep;
      }
    const parent = parentOf(state, def.id);
    const taken = subRooms(state).some((x) => x.id !== def.id && parentOf(state, x.id) === parent && !(state.rooms[x.id].size > 0));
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
      state.idle += state.crews[key];
      delete state.crews[key];
    }
}

/** Where a room's dig crew is kept among the crews: kobolds who only dig, even while there are working spots free. */
export const digKey = (room: string) => `dig:${room}`;

/** Can this room have a dig crew? Every work room, the lab and the shaman circle: the lair and the den only dig already, and subrooms are dug from their parent. */
export function hasDigCrew(state: GameState, room: string): boolean {
  const def = roomDef(room);
  return !!def?.makes && !def.parent && roomOpen(state, room);
}

// ---------- what the new rooms do ----------

/** A bonus that grows by `per` for each worker, up to `cap`. */
function perWorker(state: GameState, id: string, b: { per: number; cap: number }): number {
  if (!state.rooms[id]) return 0;
  return Math.min(b.cap, b.per * working(state, id));
}

/** Share less the kobolds eat: the kitchen. */
export const kitchenCut = (s: GameState) => perWorker(s, 'kitchen', NEW.kitchen);
/** Arrivals this much faster: the nursery. */
export const nurseryBoost = (s: GameState) => perWorker(s, 'nursery', NEW.nursery);
/** Research this much faster: the archive. */
export const archiveBoost = (s: GameState) => perWorker(s, 'archive', NEW.archive);
/** The crafting bench this much faster: the dwarf forge. */
export const forgeSpeed = (s: GameState) => perWorker(s, 'dwarf-forge', NEW.forge);
/** Share less iron gear takes: the dwarf forge. */
export const forgeIronCut = (s: GameState) => perWorker(s, 'dwarf-forge', { per: NEW.forge.iron, cap: NEW.forge.ironCap });
/** Discoveries this much more often: the scrying pool. */
export const scryingBoost = (s: GameState) => perWorker(s, 'scrying-pool', NEW.scrying);
/** Share sooner raids come home: the war camp. */
export const warCampCut = (s: GameState) => perWorker(s, 'war-camp', NEW.warCamp);
/** Raids this much sooner: the sky peak's eyrie. */
export const eyrieCut = (s: GameState) => perWorker(s, 'eyrie', TUNING.sites.eyrie);

/** The trading post's swap, defaulting to stone for wood. */
export function tradeOf(state: GameState): { from: ResourceId; to: ResourceId } {
  return state.rooms['trading-post']?.trade ?? { from: 'stone', to: 'wood' };
}

export function setTrade(state: GameState, from: ResourceId, to: ResourceId): boolean {
  const r = state.rooms['trading-post'];
  if (!r || from === to || !TRADE_GOODS.includes(from) || !TRADE_GOODS.includes(to)) return false;
  r.trade = { from, to };
  return true;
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
  for (const def of [...slotRooms(state), ...subRooms(state)]) {
    const r = state.rooms[def.id];
    if (r.refit && at >= r.refit) {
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

/** Helper for the Rooms tab: the trainers' line. */
export function trainedLine(state: GameState): string {
  return `${Math.floor(state.trained)} kobolds trained. Raiders who trained here fight ×${TUNING.combat.trained} as hard.`;
}

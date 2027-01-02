// Room slots (plan 2b). The lair, den, lab, shaman circle and workshop
// are always there. Every other room holds one of the warren's work-room slots: 5 to
// start, more from Wide halls and the dwarf masons, up to 8. Each kind of room
// can be held once. A free slot can take a new room, and any room can be
// swapped for another kind in place: it keeps its size and its kobolds, costs
// a refit, and doesn't work until the refit is done. The rooms that open
// later are here too: what each one's workers do. Most of them are
// subrooms now (T, 6 Dec): see the subrooms section below.

import { kindOf, placeName, type ResourceId, roomDef, type RoomDef, ROOMS, targetDef } from './data';
import { bandOf, depthRooms } from './depths';
import { elderOf, namedIn, roomOpen } from './named';
import { perkCount } from './perks';
import { researchDef, unlocked } from './research';
import { siteDef } from './sites';
import { depthOf, type GameState } from './state';
import { HOUR, TUNING } from './tuning';
import { aRoom, bareRoom } from './words';
import { workActive } from './works';

/** What the trading post can swap. Metals stay on the hoard. */
export const TRADE_GOODS: ResourceId[] = ['wood', 'stone', 'greens', 'meat', 'iron'];

export const SLOTS = TUNING.slots;
export const NEW = TUNING.newRooms;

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
export function roomUnlocked(state: GameState, id: string, needs?: RoomDef['needs']): boolean {
  const def = roomDef(id);
  if (!def?.slot && !def?.parent) return false;
  // site rooms only on their site, and a site has no starting room its own rooms stand in for
  // a band room only in its band
  if (def.band !== undefined && (state.legacy.site !== 'depths' || bandOf(state.legacy.depth) !== def.band)) return false;
  if (def.site) return state.legacy.site === def.site || !!def.alsoAt?.includes(state.legacy.site);
  if (siteDef(state.legacy.site).rooms.some((r) => roomDef(r)?.kind === id)) return false;
  const n = needs ?? def.needs;
  if (!n) return true;
  if (n.research && !n.research.every((x) => state.research.done.includes(x))) return false;
  if (n.win && !((state.dragon.wins[n.win] ?? 0) > 0)) return false;
  if (n.clutch && !state.clutch) return false;
  // a subroom only pays once its parent is big: below this its spots cost more than it gives
  if (n.parentSpots && def.parent && rawFits(state, roomFor(state, def.parent)) < n.parentSpots) return false;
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
  const names = (n.research ?? []).map((id) => researchDef(id)?.name ?? id);
  if (n.win) {
    const t = targetDef(n.win);
    names.push(`a win against the ${t ? placeName(t) : n.win.replace(/-/g, ' ')}`);
  }
  if (n.clutch) names.push(`a warren of ${TUNING.newRooms.clutchAt} kobolds laying eggs`);
  if (n.parentSpots && def.parent) names.push(`${bareName(roomDef(def.parent)?.name ?? def.parent)} fitting ${n.parentSpots} workers`);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
}

/** "the moss fields" from "Moss fields". */
function bareName(name: string): string {
  return `the ${name.toLowerCase()}`;
}

/** "It takes 12,000 mushroom wood and 8,000 stone." */
export function costText(c: { wood: number; stone: number }): string {
  return `It takes ${c.wood.toLocaleString('en-US')} mushroom wood and ${c.stone.toLocaleString('en-US')} stone.`;
}

/** "The archive", "The ash pits", "The watch": a room's name to start a sentence. */
export function roomThe(name: string): string {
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

export function pay(state: GameState, swap: boolean): boolean {
  const c = refitCost(state, swap);
  if (state.res.wood < c.wood || state.res.stone < c.stone) return false;
  state.res.wood -= c.wood;
  state.res.stone -= c.stone;
  return true;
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

/** Subrooms this room will take once it's dug big enough: everything else they need is done. For the room card. */
export function subsWaitingForSize(state: GameState, room: string): RoomDef[] {
  return ROOMS.filter((r) => {
    if (!r.parent || state.rooms[r.id] || parentOf(state, r.id) !== room || !r.needs?.parentSpots || roomUnlocked(state, r.id))
      return false;
    const { parentSpots: _, ...rest } = r.needs;
    return roomUnlocked(state, r.id, rest);
  });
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
/** The workshop this much faster: the dwarf forge. */
export const forgeSpeed = (s: GameState) => perWorker(s, 'dwarf-forge', NEW.forge);
/** Share less iron gear takes: the dwarf forge. */
export const forgeIronCut = (s: GameState) => perWorker(s, 'dwarf-forge', { per: NEW.forge.iron, cap: NEW.forge.ironCap });
/** Discoveries this much more often: the scrying pool. */
export const scryingBoost = (s: GameState) => perWorker(s, 'scrying-pool', NEW.scrying);
/** Share sooner raids come home: the war camp. */
export const warCampCut = (s: GameState) => perWorker(s, 'war-camp', NEW.warCamp);
/** Raids this much sooner: the sky peak's eyrie. */
export const eyrieCut = (s: GameState) => perWorker(s, 'eyrie', TUNING.sites.eyrie);

export function setTrade(state: GameState, from: ResourceId, to: ResourceId): boolean {
  const r = state.rooms['trading-post'];
  if (!r || from === to || !TRADE_GOODS.includes(from) || !TRADE_GOODS.includes(to)) return false;
  r.trade = { from, to };
  return true;
}

/** Helper for the Rooms tab: the trainers' line. */
export function trainedLine(state: GameState): string {
  return `${Math.floor(state.trained)} kobolds trained. Raiders who trained here fight ×${TUNING.combat.trained} as hard.`;
}

// ---------- who's in the rooms ----------

/** Every kobold in the warren, named or not (not counting the Chief). */
export function population(state: GameState): number {
  let n = state.idle + state.legacy.founders + state.named.length + (state.dragon.raid?.sent ?? 0);
  for (const c of Object.values(state.crews)) n += c;
  for (const d of state.discoveries) n += d.n;
  return n;
}

/** Everyone put in a room: the crowd plus named kobolds. */
export function inRoom(state: GameState, room: string): number {
  return (state.crews[room] ?? 0) + namedIn(state, room).length;
}

export function roomSize(state: GameState, room: string): number {
  return state.rooms[room]?.size ?? 0;
}

/** Working spots a room's size gives, before any subroom takes some. */
export function rawFits(state: GameState, room: string): number {
  return Math.floor((roomSize(state, room) / TUNING.pacesPerWorker) * (1 + TUNING.perk.roomy * perkCount(state, room, 'roomy')) + 1e-9);
}

/**
 * The spots a room has for a subroom: its working spots, or for the den
 * (which has beds, not spots) its size at the usual paces a worker. The den's
 * subroom takes no beds.
 */
export function subSpace(state: GameState, room: string): number {
  if (!roomOpen(state, room)) return 0;
  // the buried city's den has room for twice the brood
  const city = room === 'den' && depthOf(state) > 0 && bandOf(state.legacy.depth) === 2 ? TUNING.depths.cityBrood : 1;
  return Math.floor(rawFits(state, room) * city + 1e-9);
}

/** Spots a room's subroom is using (none while it's being fitted out). */
function subUse(state: GameState, room: string): number {
  const sub = subroomIn(state, room);
  if (!sub || refitting(state, sub.id)) return 0;
  return Math.min(inRoom(state, sub.id), subSpace(state, room));
}

/** How many can work a room at once. The lair and den have no work: everyone there digs. A subroom works in its parent's spots, and takes them first. */
export function fits(state: GameState, room: string): number {
  const def = roomDef(room);
  if (!def?.makes) return 0;
  if (def.parent) return subSpace(state, parentOf(state, room));
  return Math.max(0, rawFits(state, room) - subUse(state, room));
}

export function working(state: GameState, room: string): number {
  // a room being refitted doesn't work yet
  if (refitting(state, room)) return 0;
  return Math.min(inRoom(state, room), fits(state, room));
}

/** Kobolds in a room beyond what it fits, and its dig crew. They dig it bigger. */
export function spare(state: GameState, room: string): number {
  // kobolds in a room being refitted wait for it rather than dig; a subroom is dug from its parent
  if (refitting(state, room) || roomDef(room)?.parent) return 0;
  // the den's elder looks after the den rather than digging it
  const elder = room === 'den' && elderOf(state, 'den') ? 1 : 0;
  return Math.max(0, inRoom(state, room) - elder - fits(state, room)) + (state.crews[digKey(room)] ?? 0);
}

/** A subroom's kobolds beyond the spots its parent has: they wait. */
export function waitingIn(state: GameState, room: string): number {
  if (!roomDef(room)?.parent || refitting(state, room)) return 0;
  return Math.max(0, inRoom(state, room) - fits(state, room));
}

/**
 * The most kobolds that can be put in a room, or Infinity. A room with a
 * capped bonus (the nursery, kitchen, archive, dwarf forge, scrying pool and
 * war camp) takes only as many as its bonus counts (its cap ÷ each one's share).
 */
export function crewCap(_state: GameState, room: string): number {
  const b = CREW_CAPS[room];
  return b ? Math.round(b.cap / b.per) : Infinity;
}

const NR = TUNING.newRooms;
/** Rooms whose bonus stops at a cap take only as many kobolds as reach it (T, 7 Dec). */
export const CREW_CAPS: Record<string, { per: number; cap: number }> = {
  nursery: NR.nursery,
  kitchen: NR.kitchen,
  archive: NR.archive,
  'dwarf-forge': NR.forge,
  'scrying-pool': NR.scrying,
  'war-camp': NR.warCamp,
};

/** Is a capped room full? */
export function crewFull(state: GameState, room: string): boolean {
  return (state.crews[room] ?? 0) >= crewCap(state, room);
}

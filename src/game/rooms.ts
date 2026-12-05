// Room slots (plan 2b). The lair, den, lab and shaman circle are always
// there. Every other room holds one of the warren's work-room slots: 5 to
// start, more from Wide halls and the dwarf masons, up to 8. Each kind of room
// can be held once. A free slot can take a new room, and any room can be
// swapped for another kind in place: it keeps its size and its kobolds, costs
// a refit, and doesn't work until the refit is done. The rooms that open
// later are here too: what each one's workers do.

import { GEMS, kindOf, ROOMS, roomDef, type ResourceId, type RoomDef } from './data';
import { capacity, gemFits, population, working } from './economy';
import { fullName } from './named';
import { unlocked } from './research';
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
  // the Depths' brood room takes a slot of its own
  if (state.legacy.site === 'depths') out.push('the brood room');
  return out;
}

export function slotCount(state: GameState): number {
  return Math.min(SLOTS.max, SLOTS.start + slotSources(state).length);
}

export function freeSlots(state: GameState): number {
  return Math.max(0, slotCount(state) - slotRooms(state).length);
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

/** Can this kind of room be built or swapped in this run? */
export function roomUnlocked(state: GameState, id: string): boolean {
  const def = roomDef(id);
  if (!def?.slot) return false;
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

/** What still has to happen before a kind of room opens, for the build list. */
export function roomNeeds(def: RoomDef): string {
  const n = def.needs;
  if (!n) return '';
  if (n.win) return `win against the ${n.win.replace('-', ' ')}`;
  return (n.research ?? []).join(', ');
}

/** Is a room still being refitted (new or swapped)? It doesn't work, and its kobolds wait. */
export function refitting(state: GameState, id: string): boolean {
  return (state.rooms[id]?.refit ?? 0) > 0;
}

export function refitCost(): { wood: number; stone: number } {
  return { ...SLOTS.refit };
}

function pay(state: GameState): boolean {
  const c = refitCost();
  if (state.res.wood < c.wood || state.res.stone < c.stone) return false;
  state.res.wood -= c.wood;
  state.res.stone -= c.stone;
  return true;
}

/** Why a room can't be built or swapped in, or null. */
export function changeBlocked(state: GameState, to: string, from?: string): string | null {
  const def = roomDef(to);
  if (!def?.slot) return 'No such room.';
  if (state.rooms[to]) return `The warren already has a ${def.name.toLowerCase()}.`;
  if (!roomUnlocked(state, to)) {
    if (def.site) return `Only at ${siteDef(def.site).name.toLowerCase()}.`;
    if (!def.needs) return `${siteDef(state.legacy.site).name} has no ${def.name.toLowerCase()}.`;
    return `Not open yet: ${roomNeeds(def)}.`;
  }
  const same = def.kind && roomFor(state, def.kind);
  if (same && same !== from && state.rooms[same]) return `The ${roomDef(same)!.name.toLowerCase()} already does that job.`;
  if (from) {
    if (!roomDef(from)?.slot || !state.rooms[from]) return 'No such room to swap.';
    if (refitting(state, from)) return 'That room is still being refitted.';
    if (kindOf(from) === 'fields' && state.legacy.committed > 0) return 'The kobolds committed to the grand work need these greens until the send-off.';
  } else if (freeSlots(state) <= 0) return 'No free slot.';
  const c = refitCost();
  if (state.res.wood < c.wood || state.res.stone < c.stone) return `It takes ${c.wood} wood and ${c.stone} stone.`;
  return null;
}

/** Dig a new room into a free slot. It starts at the usual size and opens once refitted. Returns a chronicle line, or null. */
export function buildRoom(state: GameState, id: string, t: number): string | null {
  if (changeBlocked(state, id) || !pay(state)) return null;
  state.rooms[id] = { size: TUNING.roomStart, refit: t + SLOTS.refitHours * HOUR * 1000 };
  shuffleSnails(state);
  const def = roomDef(id)!;
  return `The kobolds started fitting out a ${def.name.toLowerCase()}. It will be ready in ${SLOTS.refitHours} hours.`;
}

/**
 * Turn a room into another kind in place. It keeps its size and its crowd,
 * who take up the new job once it's refitted. A named kobold there goes back
 * to the crowd: the seat they held is gone.
 */
export function swapRoom(state: GameState, from: string, to: string, t: number): string | null {
  if (changeBlocked(state, to, from) || !pay(state)) return null;
  const old = roomDef(from)!;
  const def = roomDef(to)!;
  state.rooms[to] = { size: state.rooms[from].size, refit: t + SLOTS.refitHours * HOUR * 1000 };
  delete state.rooms[from];
  const crowd = state.crews[from] ?? 0;
  delete state.crews[from];
  const left: string[] = [];
  state.named = state.named.filter((k) => {
    if (k.room !== from) return true;
    left.push(fullName(k));
    return false;
  });
  state.crews[to] = crowd + left.length;
  delete state.candidates[from];
  if (state.newcomer === from) state.newcomer = to;
  if (state.kogoat.room === from) state.kogoat.room = 'lair';
  shuffleSnails(state);
  const who = left.length ? ` ${left.join(' and ')} went back to the crowd: the ${old.name.toLowerCase()} needs no elder now.` : '';
  return `The ${old.name.toLowerCase()} is being refitted as a ${def.name.toLowerCase()}. It will be ready in ${SLOTS.refitHours} hours.${who}`;
}

/** Settle a new warren on a site: its five starting rooms, the greens room at the moss fields' starting size. */
export function settle(state: GameState, site: string) {
  state.legacy.site = site;
  for (const def of ROOMS) if (def.slot) delete state.rooms[def.id];
  const ids = site === 'depths' ? depthRooms(state.legacy.depth) : siteDef(site).rooms;
  for (const id of ids) state.rooms[id] = { size: kindOf(id) === 'fields' ? TUNING.fieldsStart : TUNING.roomStart };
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

/** Gems the cutters make an hour at full pace. */
export function gemCutRate(state: GameState): number {
  return working(state, 'gem-cutters') * NEW.gemCut.perHour;
}

/** Kobolds the pit trains an hour at full pace. */
export function trainRate(state: GameState): number {
  return working(state, 'training-pit') / NEW.trainHours;
}

/**
 * `h` hours of the new rooms' work (slowed by food, `f`): refits finishing,
 * the gem cutters, the traders and the training pit. `keep` stores a good
 * and returns how much fit.
 */
export function roomsStep(state: GameState, h: number, f: number, at: number, rand: () => number, keep: (res: ResourceId, n: number) => number): string[] {
  const out: string[] = [];
  for (const def of slotRooms(state)) {
    const r = state.rooms[def.id];
    if (r.refit && at >= r.refit) {
      delete r.refit;
      out.push(`The ${def.name.toLowerCase()} is ready. The ${def.worker}s have started work.`);
    }
  }
  // the gem cutters: quartz or amber, while stone, copper and room on the hoard last
  const cut = state.rooms['gem-cutters'];
  if (cut && !cut.refit) {
    const C = NEW.gemCut;
    cut.made = (cut.made ?? 0) + gemCutRate(state) * f * h;
    while (cut.made >= 1 && state.res.stone >= C.stone && state.res.copper >= C.copper && gemFits(state)) {
      cut.made -= 1;
      state.res.stone -= C.stone;
      state.res.copper -= C.copper;
      const g = GEMS[rand() < 0.5 ? 0 : 1];
      state.gems[g.id] = (state.gems[g.id] ?? 0) + 1;
      state.totalEarned += g.value;
    }
    // nothing piles up while they're stuck
    cut.made = Math.min(cut.made, 1);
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

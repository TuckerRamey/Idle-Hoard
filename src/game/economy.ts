// The warren's economy: who works where, what rooms make and hold, food,
// digging, kobolds arriving, and time passing. Pure functions over GameState.

import { colonyIncome, colonyStep } from './colonies';
import { GEMS, kindOf, RESOURCES, ROOMS, roomDef, type ResourceId } from './data';
import { dragonStep, jewelShine, meatGrowing } from './dragon';
import { giftBonus, hasForm } from './forms';
import { discoveryStep, exploreStep } from './expeditions';
import { craftStep } from './craft';
import { CRAFTER, elderBonus, elderOf, namedIn, namedStep, roomOpen } from './named';
import { chiefBonus, chiefHas, chiefPerkStrength, offerChiefPerk, perkCount } from './perks';
import { keepsakeAll, keepsakeMult } from './keepsakes';
import { kogoatAll, kogoatRoomBonus, kogoatStep, pileAppeal, pilePaces } from './kogoat';
import { challengeOn, eggShine, eyeAll, hatBeds, notebookResearch, rank } from './heirlooms';
import { legacyStep } from './legacy';
import { addPoints, flat, isDone, lairShare, mult } from './research';
import { mishapStep } from './mishaps';
import { refineStep } from './shaman';
import { snailStep } from './snails';
import { STORY_ROOMS, storyStep } from './stories';
import {
  archiveBoost,
  deepDigMult,
  digKey,
  hasDigCrew,
  kitchenCut,
  nurseryBoost,
  parentOf,
  refitting,
  roomFor,
  roomsStep,
  slotRooms,
  subroomIn,
  subRooms,
} from './rooms';
import { adaptBonus, hasTrueForm, siteIs, siteRes, sitesStep } from './sites';
import { emptyRes, rng, type GameState } from './state';
import { committedEaters, workActive } from './works';
import { bandOf, depthEat, depthOf, depthsStep } from './depths';
import { lightFactor, litShare, oilStep } from './light';
import { deepRaidStep } from './deep-raids';
import { findPlaces } from './raids';
import { HOUR, TUNING } from './tuning';

// ---------- people ----------

/** Every kobold in the warren, named or not (not counting the Chief). */
export function population(state: GameState): number {
  let n = state.idle + state.named.length + (state.dragon.raid?.sent ?? 0);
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
function rawFits(state: GameState, room: string): number {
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

/** The size a room must reach to fit one more worker (or, for the den, one more bed). Null for the lair. */
export function nextSpotAt(state: GameState, room: string): number | null {
  if (room === 'den') {
    const per = TUNING.pacesPerBed / (mult(state, 'beds') * (1 + TUNING.perk.snug * perkCount(state, 'den', 'snug')) * coldDen(state));
    return (beds(state) + 1) * per;
  }
  const def = roomDef(room);
  if (!def?.makes || def.parent) return null;
  const per = TUNING.pacesPerWorker / (1 + TUNING.perk.roomy * perkCount(state, room, 'roomy'));
  return (rawFits(state, room) + 1) * per;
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

export function beds(state: GameState): number {
  return Math.floor(
    (roomSize(state, 'den') / TUNING.pacesPerBed) *
      mult(state, 'beds') *
      hatBeds(state) *
      (1 + TUNING.perk.snug * perkCount(state, 'den', 'snug')) *
      coldDen(state) +
      1e-9,
  );
}

/** The sky peak's den is cold: fewer beds fit. */
function coldDen(state: GameState): number {
  return siteIs(state, 'sky-peak') ? TUNING.sites.skyBeds : 1;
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

/**
 * Move crowd kobolds between idle and a room: k > 0 takes them from idle,
 * k < 0 sends them back. Returns how many moved.
 */
export function assign(state: GameState, room: string, k: number): number {
  if (Number.isNaN(k) || k === 0 || !roomOpen(state, room)) return 0;
  if (k > 0) {
    // a subroom fills only as far as its parent has spots
    const room_ = roomDef(room)?.parent ? Math.min(crewCap(state, room), subSpace(state, parentOf(state, room))) : crewCap(state, room);
    const n = Math.min(Math.floor(k), state.idle, room_ - inRoom(state, room));
    if (n <= 0) return 0;
    state.idle -= n;
    state.crews[room] = (state.crews[room] ?? 0) + n;
    return n;
  }
  let n = Math.min(Math.floor(-k), state.crews[room] ?? 0);
  // while kobolds are committed to a grand work, the fields keep enough workers to feed everyone
  if (n > 0 && kindOf(room) === 'fields') n = Math.min(n, fieldsFree(state, room));
  if (n <= 0) return 0;
  state.crews[room] -= n;
  state.idle += n;
  return -n;
}

/** Is a subroom out of space: as many put in as its parent has spots, short of its cap? */
export function subOutOfRoom(state: GameState, room: string): boolean {
  if (!roomDef(room)?.parent) return false;
  return inRoom(state, room) >= subSpace(state, parentOf(state, room)) && !crewFull(state, room);
}

/**
 * Move crowd kobolds between idle and a room's dig crew: k > 0 takes them
 * from idle, k < 0 sends them back. Returns how many moved.
 */
export function assignDig(state: GameState, room: string, k: number): number {
  if (Number.isNaN(k) || k === 0 || !hasDigCrew(state, room)) return 0;
  const key = digKey(room);
  const n = k > 0 ? Math.min(Math.floor(k), state.idle) : -Math.min(Math.floor(-k), state.crews[key] ?? 0);
  if (n === 0) return 0;
  state.idle -= n;
  state.crews[key] = (state.crews[key] ?? 0) + n;
  if (state.crews[key] <= 0) delete state.crews[key];
  return n;
}

/**
 * Field kobolds who can leave the fields: all of them, unless kobolds are
 * committed to a grand work. Then only as many as keep the greens made at
 * least what everyone eats, committed kobolds included.
 */
export function fieldsFree(state: GameState, room = roomFor(state, 'fields')): number {
  const crew = state.crews[room] ?? 0;
  if (state.legacy.committed <= 0 || crew <= 0) return crew;
  const fed = (n: number) => {
    state.crews[room] = crew - n;
    state.idle += n;
    const f = food(state);
    state.crews[room] = crew;
    state.idle -= n;
    return f.made >= f.wanted;
  };
  if (fed(crew)) return crew;
  let lo = 0;
  let hi = crew;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fed(mid)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// ---------- rates ----------

/** Everything a little better from the odd lucky oddity (the keepsakes and the Kogoat). */
export function generalMult(state: GameState): number {
  return keepsakeAll(state) * kogoatAll(state) * eyeAll(state) * chiefBonus(state, 'rallying', TUNING.chiefPerk.rallying);
}

const ROOM_TARGET: Record<string, 'greens' | 'meat' | 'wood' | 'stone' | 'research' | 'explore' | 'refine'> = {
  fields: 'greens',
  pens: 'meat',
  grove: 'wood',
  quarry: 'stone',
  lab: 'research',
  expedition: 'explore',
  shrine: 'refine',
};

/** How much better than plain a room works: research, its elder and oddities. Not counting food. */
export function roomMult(state: GameState, id: string, now = state.lastTick): number {
  let m = generalMult(state) * elderBonus(state, id, now);
  // a site room works like the starting room it stands in for
  const room = kindOf(id);
  const target = ROOM_TARGET[room];
  if (target) m *= mult(state, 'mult', target) * siteRes(state, target);
  if (room === 'lab') m *= notebookResearch(state) * (1 + archiveBoost(state)) * (1 + adaptBonus(state, 'rune-marked'));
  if (room === 'fields') m *= keepsakeMult(state, 'greens') * (hasTrueForm(state, 'moss') ? TUNING.trueForms.mossGreens : 1);
  if (room === 'expedition') m *= keepsakeMult(state, 'explore');
  if (room === 'shrine' && hasForm(state, 'silver')) m *= TUNING.forms.silverRefine;
  if (room === 'shrine') m *= 1 + giftBonus(state, 'gold-hungry');
  // the Depths: light, and Moss terraces only where it's lit
  if (depthOf(state)) {
    m *= lightFactor(state, id);
    if (room === 'fields' && isDone(state, 'moss-terraces')) m *= 1 + TUNING.depths.mossLit * litShare(state);
  }
  if (room === 'expedition') m *= (1 + giftBonus(state, 'sharp-eyed')) * (workActive(state, 'tunnel') ? TUNING.works.tunnelExplore : 1);
  return m * (1 + kogoatRoomBonus(state, id));
}

/** What one worker in a room makes per hour, before food. */
export function perWorker(state: GameState, id: string, now = state.lastTick): number {
  const room = kindOf(id);
  const rate = roomDef(id)?.rate;
  const per =
    rate === undefined
      ? TUNING.perWorkerPerHour
      : { ...TUNING.perWorkerPerHour, greens: rate, meat: rate, wood: rate, stone: rate, explore: rate };
  const base: Record<string, number> = {
    fields: per.greens + flat(state, 'greens'),
    pens: per.meat + flat(state, 'meat'),
    grove: per.wood + flat(state, 'wood'),
    quarry: per.stone + flat(state, 'stone'),
    lab: per.research,
    expedition: per.explore,
    shrine: TUNING.shamanWorthPerHour,
  };
  return (base[room] ?? 0) * roomMult(state, id, now);
}

/** A room's whole output per hour at full pace (food aside). */
export function roomOutput(state: GameState, room: string, now = state.lastTick): number {
  if (!roomOpen(state, room)) return 0;
  return working(state, room) * perWorker(state, room, now);
}

/** Copper per hour the Chief brings in personally. */
export function chiefRate(state: GameState): number {
  if (!state.chief) return 0;
  const scavenger = chiefHas(state, 'scavenger') ? 1 + (TUNING.chiefPerk.scavenger - 1) * chiefPerkStrength(state) : 1;
  return TUNING.chiefCopperPerHour * generalMult(state) * scavenger * mult(state, 'chiefCopper');
}

/** Copper per hour the explorers bring back as shiny things. */
export function shinyRate(state: GameState, now = state.lastTick): number {
  return (
    working(state, roomFor(state, 'expedition')) *
    TUNING.perWorkerPerHour.shinies *
    generalMult(state) *
    elderBonus(state, roomFor(state, 'expedition'), now) *
    mult(state, 'mult', 'shinies') *
    (1 + TUNING.perk.magpie * perkCount(state, roomFor(state, 'expedition'), 'magpie')) *
    (1 + giftBonus(state, 'magpie-eyed'))
  );
}

// ---------- storage ----------

/** Which room holds each good. Metals live on the hoard in the lair, with no limit. */
const STORE: Partial<Record<ResourceId, { room: string; rate: number }>> = {
  greens: { room: 'fields', rate: TUNING.perWorkerPerHour.greens },
  meat: { room: 'pens', rate: TUNING.perWorkerPerHour.meat },
  wood: { room: 'grove', rate: TUNING.perWorkerPerHour.wood },
  stone: { room: 'quarry', rate: TUNING.perWorkerPerHour.stone },
  iron: { room: 'quarry', rate: 12 },
};

/** The room that holds a good: the warren's room of that kind (a site room stands in for its starting room). */
export function storeRoom(state: GameState, res: ResourceId): string {
  const r = STORE[res]?.room;
  return r ? roomFor(state, r) : 'lair';
}

/**
 * How much of a good can be held: a room holds `storageHours` of work at
 * full capacity, so being away for a day loses nothing.
 */
export function capacity(state: GameState, res: ResourceId): number {
  const s = STORE[res];
  if (!s) return Infinity;
  const room = roomFor(state, s.room);
  const m = mult(state, 'storage') * (1 + TUNING.perk.packer * perkCount(state, room, 'packer'));
  const fit = Math.max(1, fits(state, room));
  return Math.floor(TUNING.storageHours * fit * s.rate * m);
}

// ---------- the hoard's room in the lair ----------

const HOARD_METALS = ['copper', 'silver', 'gold', 'platinum'] as const;

/** Cubic paces the hoard takes up in the lair. */
export function hoardPaces(state: GameState): number {
  let pieces = 0;
  for (const m of HOARD_METALS) pieces += state.res[m];
  let gems = 0;
  for (const g of GEMS) gems += state.gems[g.id] ?? 0;
  return pieces / TUNING.hoardSpace.piecesPerPace + gems / TUNING.hoardSpace.gemsPerPace;
}

/** Room in the lair the dragon and the hoard share. */
export function lairUsable(state: GameState): number {
  // the Kogoat's pile sits in a corner of it
  // the Hoard dragon and Coin towers make the lair hold more
  const hoard = (hasTrueForm(state, 'hoard') ? TUNING.trueForms.hoardLair : 1) * mult(state, 'hoardSpace');
  return Math.max(0, roomSize(state, 'lair') * lairShare(state) * hoard - pilePaces(state));
}

/** Paces of the lair still free: neither dragon nor hoard. */
export function lairFree(state: GameState): number {
  return Math.max(0, lairUsable(state) - (state.dragon.hatched ? state.dragon.size : 0) - hoardPaces(state));
}

/** Can one more gem go on the hoard? */
export function gemFits(state: GameState): boolean {
  return lairFree(state) >= 1 / TUNING.hoardSpace.gemsPerPace;
}

/** Add a good, up to what its room can hold. Returns how much was kept. */
export function store(state: GameState, res: ResourceId, amount: number): number {
  if (!(amount > 0)) return 0;
  const room = (HOARD_METALS as readonly string[]).includes(res)
    ? lairFree(state) * TUNING.hoardSpace.piecesPerPace
    : capacity(state, res) - state.res[res];
  const kept = Math.min(amount, Math.max(0, room));
  state.res[res] += kept;
  const v = RESOURCES.find((r) => r.id === res)?.value;
  if (v) state.totalEarned += kept * v;
  return kept;
}

/** The hoard's worth in copper: every metal and gem on it. */
export function hoardValue(state: GameState): number {
  return rawHoardValue(state) * shine(state);
}

/**
 * The hoard's worth before shine: metals, plus gems (worth more with Gem
 * cutting). The tomb and the legacy count this, so shine doesn't snowball.
 */
export function rawHoardValue(state: GameState): number {
  let v = 0;
  for (const r of RESOURCES) if (r.value) v += state.res[r.id] * r.value;
  let g = 0;
  for (const x of GEMS) g += (state.gems[x.id] ?? 0) * x.value;
  return v + g * mult(state, 'gemWorth');
}

/** How much more the hoard counts for: heirlooms and lineage research. */
export function shine(state: GameState): number {
  return eggShine(state) * mult(state, 'shine') * jewelShine(state) * (hasTrueForm(state, 'sun') ? TUNING.trueForms.sunShine : 1);
}

// ---------- food ----------

export interface FoodPicture {
  /** Greens made per hour (field kobolds never slow down). */
  made: number;
  /** Greens wanted per hour at full pace: kobolds eating, and the pens' grubs. */
  wanted: number;
  /** How hard everyone else works: 1, or less while greens run short. */
  factor: number;
}

export function greensEaten(state: GameState): number {
  const fields = roomFor(state, 'fields');
  const light = Math.min(1, TUNING.perk.lightEaters * perkCount(state, fields, 'light-eaters'));
  // kobolds committed to a grand work eat 1.5× until the send-off, instead of their own food
  return (population(state) - inRoom(state, fields) * light + committedEaters(state)) * eatPerKobold(state);
}

export function pensGreens(state: GameState): number {
  const pens = roomFor(state, 'pens');
  // the frog ponds' frogs catch their own flies
  if (roomDef(pens)?.noGreens) return 0;
  return working(state, pens) * TUNING.pensGreensPerHerder * (1 - TUNING.perk.carefulFeeder * perkCount(state, pens, 'careful-feeder'));
}

/**
 * The food picture for the next `dt` seconds. While there are greens in
 * store, everyone works at full pace. When the store runs dry, everyone but
 * the field kobolds slows down to match what the fields make. Nobody starves.
 */
export function food(state: GameState, dt = 0): FoodPicture {
  // the fields and any colonies on food focus
  const made = roomOutput(state, roomFor(state, 'fields')) + (colonyIncome(state).greens ?? 0);
  const wanted = greensEaten(state) + pensGreens(state);
  if (wanted <= 0) return { made, wanted, factor: 1 };
  const hours = dt / HOUR;
  const supply = made + (hours > 0 ? state.res.greens / hours : state.res.greens > 1 ? Infinity : 0);
  return { made, wanted, factor: Math.min(1, supply / wanted) };
}

// ---------- digging ----------

/** Wood and stone for one more cubic pace of a room this big. */
export function digCost(state: GameState, size: number, room = ''): { wood: number; stone: number } {
  const work = room !== '' && room !== 'den' && room !== 'lair';
  const k =
    (1 + TUNING.digCostRise) ** ((work ? Math.max(0, size - TUNING.workRoomDigOffset) : size) / TUNING.digCostStep) *
    (work ? deepDigMult(state, room) : 1) *
    mult(state, 'digCost') *
    (room === 'lair' ? mult(state, 'lairDig') : 1) *
    (room ? 1 - TUNING.perk.thrifty * perkCount(state, room, 'thrifty') : 1);
  return { wood: TUNING.digCostBase.wood * k, stone: TUNING.digCostBase.stone * k };
}

/** A room's first easyDigPaces are cleared faster (not the den). */
export function easyDig(state: GameState, room: string): number {
  return room !== 'den' && roomSize(state, room) < TUNING.easyDigPaces ? TUNING.easyDigMult : 1;
}

/** Paces per hour the spare kobolds in a room dig, before costs and food. */
export function digRate(state: GameState, room: string): number {
  if (room === 'den' && challengeOn(state, 'small-band')) return 0;
  return (
    spare(state, room) *
    TUNING.digPacesPerHour *
    easyDig(state, room) *
    mult(state, 'mult', 'dig') *
    generalMult(state) *
    keepsakeMult(state, 'dig') *
    (1 + TUNING.perk.tunneler * perkCount(state, room, 'tunneler')) *
    chiefBonus(state, 'hard-taskmaster', TUNING.chiefPerk.hardTaskmaster) *
    (siteIs(state, 'fire-vent') ? TUNING.sites.ventDig : 1) *
    (adaptBonus(state, 'lava-blooded') || 1)
  );
}

/** Why a room's diggers are stuck, or null. */
export function digBlocked(state: GameState, room: string): 'wood' | 'stone' | null {
  const c = digCost(state, roomSize(state, room), room);
  if (state.res.wood < c.wood) return 'wood';
  if (state.res.stone < c.stone) return 'stone';
  return null;
}

function dig(state: GameState, room: string, paces: number): number {
  const r = state.rooms[room];
  if (!r || !(paces > 0)) return 0;
  const c = digCost(state, r.size, room);
  const can = Math.min(paces, state.res.wood / c.wood, state.res.stone / c.stone);
  if (!(can > 0)) return 0;
  state.res.wood -= can * c.wood;
  state.res.stone -= can * c.stone;
  r.size += can;
  return can;
}

/** Round sizes worth a chronicle line. */
export function sizeMilestone(v: number): number {
  const steps = [1, 1.5, 2, 2.5, 4, 5, 6, 8];
  let base = 10;
  for (;;) {
    for (const x of steps) if (base * x > v + 1e-9) return base * x;
    base *= 10;
  }
}

// ---------- kobolds arriving ----------

/** How strongly the hoard draws kobolds: the dragon, the hoard's worth and the oddities. */
export function appeal(state: GameState): number {
  let a = TUNING.baseAppeal;
  a += TUNING.appealPerWorthDecade * Math.log10(1 + hoardValue(state));
  a += TUNING.appealPerDragonPace * state.dragon.size;
  a += TUNING.appealPerOddity * Object.keys(state.oddities).length;
  a += pileAppeal(state);
  a += chiefAppeal(state);
  a += formAppeal(state);
  // the den's elder makes the warren a nicer place to come to
  return a * elderBonus(state, 'den', state.lastTick);
}

/** Appeal from a Gold dragon. */
export function formAppeal(state: GameState): number {
  return hasForm(state, 'gold') ? TUNING.forms.goldAppeal : 0;
}

/** Appeal from the Chief's Hoard-proud perk. */
export function chiefAppeal(state: GameState): number {
  return chiefHas(state, 'hoard-proud') ? TUNING.chiefPerk.hoardProud * chiefPerkStrength(state) : 0;
}

/** Hours of greens in store that count toward feeding a newcomer. */
const STOCK_HOURS = 12;

/** Greens one kobold eats an hour, after research. */
export function eatPerKobold(state: GameState): number {
  return (
    TUNING.greensPerKobold *
    mult(state, 'eat') *
    (1 - kitchenCut(state)) *
    (1 - adaptBonus(state, 'webbed-feet')) *
    (workActive(state, 'larder') ? TUNING.works.larderEat : 1) *
    depthEat(state)
  );
}

/** Spare greens an hour that bring kobolds at full speed: arrivalFoodKobolds kobolds' worth of eating. */
export function arrivalFoodSpare(state: GameState): number {
  return TUNING.arrivalFoodKobolds * eatPerKobold(state);
}

/** 0 to 1: how much food lets kobolds in. Just enough food lets nobody in. */
export function arrivalFood(state: GameState): number {
  const wanted = greensEaten(state) + pensGreens(state);
  if (wanted <= 0) return 1;
  const supply = roomOutput(state, roomFor(state, 'fields')) + state.res.greens / STOCK_HOURS;
  const need = arrivalFoodSpare(state);
  if (need <= 0) return supply > wanted ? 1 : 0;
  return Math.max(0, Math.min(1, (supply - wanted) / need));
}

/**
 * Seconds between arrivals: appeal draws them in, a crowded warren puts them
 * off, and short food slows them. Infinity when food stops them.
 */
export function arrivalSeconds(state: GameState): number {
  const f = arrivalFood(state);
  if (f <= 0) return Infinity;
  // the Depths: nobody wanders in; the brood room hatches them
  if (depthOf(state) > 0) {
    const keepers = working(state, roomFor(state, 'brood'));
    return keepers > 0 ? (TUNING.depths.broodHours * HOUR) / (keepers * (1 + nurseryBoost(state)) * mult(state, 'arrivals')) / f : Infinity;
  }
  const pop = population(state);
  const crowd = (1 + (pop / TUNING.crowdScale) ** TUNING.crowdPower) * Math.min(1, ((pop + 1) / TUNING.earlyKobolds) ** 2);
  return (
    Math.max(
      TUNING.minArrivalSeconds,
      ((TUNING.secondsPerAppeal / Math.max(1, appeal(state))) * crowd) / (hatBeds(state) * arrivalBoost(state)),
    ) / f
  );
}

/** Kobolds come faster for the town bell, and while the Kogoat is in the den. */
export function arrivalBoost(state: GameState): number {
  return (
    keepsakeMult(state, 'arrivals') *
    (1 + kogoatRoomBonus(state, 'den')) *
    chiefBonus(state, 'big-talker', TUNING.chiefPerk.bigTalker) *
    (1 + giftBonus(state, 'silver-tongued')) *
    (1 + nurseryBoost(state)) *
    (siteIs(state, 'sky-peak') ? TUNING.sites.skyArrivals : 1) *
    mult(state, 'arrivals')
  );
}

/** Each step of the arrival formula, for showing the player how it adds up. */
export interface ArrivalSteps {
  base: number;
  hoard: number;
  worth: number;
  dragon: number;
  oddities: number;
  oddityKinds: number;
  /** The Kogoat's pile. */
  pile: number;
  /** The Chief's Hoard-proud perk. */
  chief: number;
  /** A Gold dragon. */
  form: number;
  /** The town bell, the Kogoat in the den and the Chief's Big talker perk: arrivals this many times faster. */
  boost: number;
  /** The den's elder: appeal is multiplied by this (1 with no elder). */
  denElder: number;
  appeal: number;
  /** secondsPerAppeal ÷ appeal. */
  wait: number;
  pop: number;
  /** Crowding: slower as the warren fills. */
  crowd: number;
  /** A small warren fills fast: below earlyKobolds the wait is cut. */
  early: number;
  hat: number;
  /** 0 to 1: how much food lets kobolds in. */
  food: number;
  /** The final wait in seconds (Infinity when food stops them). */
  every: number;
  free: number;
}

export function arrivalSteps(state: GameState): ArrivalSteps {
  const worth = hoardValue(state);
  const hoard = TUNING.appealPerWorthDecade * Math.log10(1 + worth);
  const dragon = TUNING.appealPerDragonPace * state.dragon.size;
  const oddityKinds = Object.keys(state.oddities).length;
  const oddities = TUNING.appealPerOddity * oddityKinds;
  const a = appeal(state);
  const pop = population(state);
  return {
    base: TUNING.baseAppeal,
    hoard,
    worth,
    dragon,
    oddities,
    oddityKinds,
    pile: pileAppeal(state),
    chief: chiefAppeal(state),
    form: formAppeal(state),
    boost: arrivalBoost(state),
    denElder: elderBonus(state, 'den', state.lastTick),
    appeal: a,
    wait: TUNING.secondsPerAppeal / Math.max(1, a),
    pop,
    crowd: 1 + (pop / TUNING.crowdScale) ** TUNING.crowdPower,
    early: Math.min(1, ((pop + 1) / TUNING.earlyKobolds) ** 2),
    hat: hatBeds(state),
    food: arrivalFood(state),
    every: arrivalSeconds(state),
    free: beds(state) - pop,
  };
}

/** Where the next newcomer goes when newcomers are set to "where needed". */
export function autoRoom(state: GameState): string {
  // the warren's room of each starting kind (a site room stands in for its starting room)
  const [FIELDS, PENS, GROVE, QUARRY, EXPEDITION] = (['fields', 'pens', 'grove', 'quarry', 'expedition'] as const).map((k) =>
    roomFor(state, k),
  );
  const fd = food(state);
  if (fd.made < fd.wanted + eatPerKobold(state) + arrivalFoodSpare(state) / 2) {
    // short on food: the fields, or once they're full, dig them bigger (fetching what digging needs first)
    if (roomOpen(state, FIELDS)) {
      if (working(state, FIELDS) < fits(state, FIELDS)) return FIELDS;
      const blocked = digBlocked(state, FIELDS);
      if (blocked === 'stone' && inRoom(state, QUARRY) < fits(state, QUARRY)) return QUARRY;
      if (blocked === 'wood' && inRoom(state, GROVE) < fits(state, GROVE)) return GROVE;
      if (spare(state, FIELDS) < 3) return FIELDS;
    }
  }
  if (state.dragon.hatched && roomOutput(state, PENS) < meatGrowing(state) * 1.1 && working(state, PENS) < fits(state, PENS)) return PENS;
  // every basic room gets someone before any gets a second, then the rooms that open later
  const later = [...slotRooms(state), ...subRooms(state)].filter((r) => r.needs).map((r) => r.id);
  for (const id of [GROVE, QUARRY, EXPEDITION, PENS, 'lab', 'shrine', ...later])
    if (roomOpen(state, id) && inRoom(state, id) === 0 && fits(state, id) > 0 && !crewFull(state, id)) return id;
  let best = '';
  let room = 0;
  for (const id of [EXPEDITION, QUARRY, GROVE, 'lab', 'shrine', PENS, FIELDS, ...later]) {
    if (!roomOpen(state, id) || crewFull(state, id)) continue;
    const free = fits(state, id) - inRoom(state, id);
    if (free > room) {
      room = free;
      best = id;
    }
  }
  if (best) return best;
  return 'den';
}

/** A new warren: the Chief and the few kobolds who came with them, idle. */
export function foundWarren(state: GameState, chief: { name: string }, t = state.lastTick) {
  state.chief = { name: chief.name, since: t, perks: [], offer: [] };
  if (state.totalEarned === 0 && population(state) === 0) state.idle += TUNING.startKobolds + TUNING.boosts.band.each * rank(state, 'band');
}

/** When the next kobold turns up, in seconds, or why nobody can. */
export function nextArrival(state: GameState): { seconds: number } | { why: 'beds' | 'food' } {
  if (beds(state) - population(state) <= 0) return { why: 'beds' };
  const every = arrivalSeconds(state);
  if (!Number.isFinite(every)) return { why: 'food' };
  return { seconds: Math.max(0, every - state.arrivalProgress) };
}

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
  const kept = store(state, res, made);
  r.gained[res] += kept;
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
    state.rooms.den.size += paces;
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
  const fd = food(state, dt);
  const f = fd.factor;
  if (f < r.hungry) r.hungry = f;
  // fields first: their greens feed everyone this step
  keep(state, r, 'greens', roomOutput(state, roomFor(state, 'fields'), at) * h);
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
  keep(state, r, 'wood', roomOutput(state, roomFor(state, 'grove'), at) * f * h);
  keep(state, r, 'stone', roomOutput(state, roomFor(state, 'quarry'), at) * f * h);
  // a second good from some site rooms (the reed beds' wood, the dwarf mine's iron)
  for (const def of slotRooms(state))
    if (def.also) keep(state, r, def.also.res, working(state, def.id) * def.also.rate * roomMult(state, def.id, at) * f * h);
  keep(state, r, 'copper', chiefRate(state) * h);
  bring(state, keep(state, r, 'copper', shinyRate(state, at) * f * h), 'copper');
  // research
  if (roomOpen(state, 'lab')) {
    for (const done of addPoints(state, roomOutput(state, 'lab', at) * f * h)) {
      r.learned.push(done.id);
      r.events.push(done.doneText);
    }
    const m = mishapStep(state, working(state, 'lab') * f * h, at, rand);
    r.events.push(...m.lines);
    r.died += m.died;
  }
  r.events.push(...refineStep(state, roomOutput(state, 'shrine', at) * f * h));
  r.events.push(...craftStep(state, f * h, at));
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
  const habit = offerChiefPerk(state, at, rand);
  if (habit) r.events.push(habit);
  r.events.push(...kogoatStep(state, at, rand));
  const hum = singingStone(state, f, at);
  if (hum) r.events.push(hum);
  r.events.push(...legacyStep(state, at));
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
  // a clock set back: credit nothing and keep the last tick, so setting it forward again doesn't pay the same hours twice
  if (now < state.lastTick) return emptyAdvance(0, 0);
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
  out.found.push(...r.found);
  if (r.hatched) out.hatched = true;
  out.hungry = Math.min(out.hungry, r.hungry);
  if ('arrived' in out && r.arrived !== undefined) out.arrived += r.arrived;
}

/** A room's display name. */
export function roomName(id: string): string {
  return id === CRAFTER ? 'Crafting bench' : id === 'idle' ? 'Idle' : (roomDef(id)?.name ?? id);
}

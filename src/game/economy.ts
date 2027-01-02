// The warren's economy: who works where, what rooms make and hold, food,
// digging and kobolds arriving. Pure functions over GameState. Who is in
// which room is in rooms.ts; time passing (the tick) is in tick.ts.

import { artCount, artTotal } from './art';
import { clawsDig, eyesExplore } from './traits';
import { colonyIncome } from './colonies';
import { GEMS, kindOf, type ResourceId, RESOURCES, roomDef } from './data';
import { depthEat } from './depths';
import { jewelShine, meatGrowing } from './dragon';
import { giftBonus, hasForm } from './forms';
import { challengeOn, eggShine, eyeAll, hatBeds, notebookResearch, rank } from './heirlooms';
import { keepsakeAll, keepsakeMult } from './keepsakes';
import { kogoatAll, kogoatRoomBonus, type Metal, pileAppeal, pilePaces, skimGem, skimMetal } from './kogoat';
import { lightFactor, litShare } from './light';
import { elderBonus, roomOpen } from './named';
import { chiefBonus, chiefHas, chiefPerkStrength, perkCount } from './perks';
import { flat, isDone, lairShare, mult } from './research';
import {
  archiveBoost,
  crewCap,
  crewFull,
  deepDigMult,
  digKey,
  fits,
  hasDigCrew,
  inRoom,
  kitchenCut,
  nurseryBoost,
  parentOf,
  population,
  rawFits,
  roomFor,
  roomSize,
  slotRooms,
  spare,
  subRooms,
  subSpace,
  working,
} from './rooms';
import { adaptBonus, hasTrueForm, siteIs, siteRes } from './sites';
import { depthOf, type GameState } from './state';
import { HOUR, TUNING } from './tuning';
import { committedEaters, workActive } from './works';

// ---------- people ----------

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
  state.crews[room] = (state.crews[room] ?? 0) - n;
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
  if (room === 'lab')
    m *=
      notebookResearch(state) *
      (1 + archiveBoost(state)) *
      (1 + adaptBonus(state, 'rune-marked')) *
      (challengeOn(state, 'unhurt') ? TUNING.legacy.cowardResearch : 1);
  if (room === 'fields') m *= keepsakeMult(state, 'greens') * (hasTrueForm(state, 'moss') ? TUNING.trueForms.mossGreens : 1);
  if (room === 'expedition') m *= keepsakeMult(state, 'explore') * eyesExplore(state);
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
  // an artifact or a hoard piece takes a gem's room
  gems += state.artifacts.length + artCount(state);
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

/** A gem comes in: onto the hoard, or the Kogoat's pile. Check gemFits first. Returns whether the hoard got it. */
export function addGem(state: GameState, id: string): boolean {
  state.totalEarned += GEMS.find((g) => g.id === id)?.value ?? 0;
  if (skimGem(state, id)) return false;
  state.gems[id] = (state.gems[id] ?? 0) + 1;
  return true;
}

/** Add a good, up to what its room can hold. Returns how much was kept, the Kogoat's share of a metal included. */
export function store(state: GameState, res: ResourceId, amount: number): number {
  if (!(amount > 0)) return 0;
  const metal = (HOARD_METALS as readonly string[]).includes(res);
  const room = metal ? lairFree(state) * TUNING.hoardSpace.piecesPerPace : capacity(state, res) - state.res[res];
  const kept = Math.min(amount, Math.max(0, room));
  state.res[res] += metal ? skimMetal(state, res as Metal, kept) : kept;
  const v = RESOURCES.find((r) => r.id === res)?.value;
  if (v) state.totalEarned += kept * v;
  return kept;
}

/** The hoard's worth in copper: every metal and gem on it. */
export function hoardValue(state: GameState): number {
  return rawHoardValue(state) * shine(state);
}

/**
 * The hoard's worth before shine: metals, artifacts and the makers' pieces,
 * plus gems (worth more with Gem cutting). The tomb and the legacy count this, so shine doesn't snowball.
 */
export function rawHoardValue(state: GameState): number {
  let v = 0;
  for (const r of RESOURCES) if (r.value) v += state.res[r.id] * r.value;
  for (const a of state.artifacts) v += a.worth;
  v += artTotal(state);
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
    (adaptBonus(state, 'lava-blooded') || 1) *
    clawsDig(state)
  );
}

/** Why a room's diggers are stuck, or null. */
export function digBlocked(state: GameState, room: string): 'wood' | 'stone' | null {
  const c = digCost(state, roomSize(state, room), room);
  if (state.res.wood < c.wood) return 'wood';
  if (state.res.stone < c.stone) return 'stone';
  return null;
}

export function dig(state: GameState, room: string, paces: number): number {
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
  const FIELDS = roomFor(state, 'fields');
  const PENS = roomFor(state, 'pens');
  const GROVE = roomFor(state, 'grove');
  const QUARRY = roomFor(state, 'quarry');
  const EXPEDITION = roomFor(state, 'expedition');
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
  for (const id of [GROVE, QUARRY, EXPEDITION, PENS, 'lab', 'shrine', 'crafter', ...later])
    if (roomOpen(state, id) && inRoom(state, id) === 0 && fits(state, id) > 0 && !crewFull(state, id)) return id;
  let best = '';
  let room = 0;
  for (const id of [EXPEDITION, QUARRY, GROVE, 'lab', 'shrine', 'crafter', PENS, FIELDS, ...later]) {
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

/** A room's display name. */
export function roomName(id: string): string {
  return id === 'idle' ? 'Idle' : (roomDef(id)?.name ?? id);
}

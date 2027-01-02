// Everything that is saved. Keep it plain JSON.

import type { ArtId } from './art';
import type { Chief } from './chief';
import type { Focus } from './colony-sites';
import type { Contest } from './rivals';
import { type MetalId, type ResourceId, ROOMS } from './data';
import { TUNING } from './tuning';

export type MotionSetting = 'normal' | 'low';

export interface Settings {
  /** 'low' animates at about 1 frame per second, for very quiet side screens. */
  motion: MotionSetting;
  /** Show the next-goal line under the dragon. */
  goal: boolean;
  /** Debug: how far (ms) the game's clock runs ahead of the real one, from speed-up and skips. */
  skew: number;
  /**
   * Debug time tracker: game seconds added by the speed-up and by skips (part of skew, split by source),
   * and `since`, the game-clock ms the tracker counts from (the game's start, or the last Clear).
   */
  debugTime: { sped: number; skipped: number; since: number };
  /** Show the debug tools in settings (dev builds and ?debug show them anyway). */
  debug: boolean;
}

export interface ChronicleEntry {
  t: number;
  text: string;
}

export const CHRONICLE_MAX = 100;

export interface Discovery {
  id: number;
  kind: string;
  name: string;
  /** How much is left to take, and how much it held when found. */
  left: number;
  total: number;
  /** Deaths per kobold-hour. */
  danger: number;
  /** Kobolds working it. */
  n: number;
  foundAt: number;
  /** Toward the next death here. */
  deathAcc: number;
  /** How much faster than the kind's base rate each kobold takes from it (finds grow richer, not bigger; 1 if missing). */
  rich?: number;
}

export type GuardedKind = 'ruin' | 'vault' | 'vein';

/** A guarded place the explorers snooped out, not taken yet. Its name, guards and loot follow from these. */
export interface Guarded {
  id: number;
  kind: GuardedKind;
  /** How many terrors out it is. */
  terror: number;
  /** A vein's kind of seam. */
  seam?: string;
}

export interface Artifact {
  name: string;
  worth: number;
  foundAt: number;
}

export interface ColonySite {
  id: number;
  /** A SITE_KINDS id. */
  kind: string;
  foundAt: number;
  /** A founded colony: its primary focus (75% of its kobolds work it) and secondary (the rest), its size, and kobolds due home. */
  colony: { focus: Focus; second: Focus; pop: number; foundedAt: number; sent?: number } | null;
}

/** A crowd kobold asking to be appointed to a seat, and the trick they'd bring. */
export interface Candidate {
  name: string;
  perk: string;
  look: number;
}

export interface NamedKobold {
  id: number;
  name: string;
  /** From the event that named them, e.g. "the Singed". */
  title: string;
  /** The room they work. */
  room: string;
  /** Hours worked since they were named. */
  hours: number;
  /** Epoch ms they became the elder of their room, or null. */
  elderSince: number | null;
  /** Which hat they wear in the cave. */
  look: number;
  traits: string[];
  history: { t: number; text: string }[];
  /** Elder perks taken (ids; Taskmaster can repeat). Cleared when the seat is given up. */
  perks: string[];
  /** Perks on offer right now, waiting for the player to pick one. */
  offer: string[];
  /** A kobold of an ancestor's line: whose line (the first of the name) and how many generations down. */
  kin?: { line: string; depth: number };
}

/** A warren's most storied named kobold, kept in the Line for its descendants. */
export interface StoriedKobold {
  name: string;
  title: string;
  look: number;
  room: string;
  /** The line it belongs to (its own name, unless it was itself a descendant) and its depth in it. */
  line: string;
  depth: number;
}

export interface FearRecord {
  count: number;
  firstAt: number;
  /** Where it first happened. */
  where: string;
}

/** What the workshop makes: kits for discoveries, and war gear. */
export type CraftLine = 'kits' | 'gear';

/** One line's settings, and the maker-hours put into its next piece. */
export interface CraftLineState {
  on: boolean;
  /** Keep what the game suggests, rather than `keep`. */
  auto: boolean;
  keep: number;
  work: number;
}

/** The grades of war gear, best first. */
export const GRADES = ['adamantite', 'mithril', 'iron'] as const;
export type Grade = (typeof GRADES)[number];
/** The grades that take dust and the dragon's fire, best first. */
export const ALLOYS = ['adamantite', 'mithril'] as const;
export type Alloy = (typeof ALLOYS)[number];
/** Sets of war gear, by grade. */
export type Gear = Record<Grade, number>;

export function noGear(): Gear {
  return { iron: 0, mithril: 0, adamantite: 0 };
}

export function countGear(g: Gear): number {
  return g.iron + g.mithril + g.adamantite;
}

/** The pile in the lair: stacked by the makers, breathed on by the dragon, then beaten into gear. */
export interface PileState {
  metal: Alloy;
  sets: number;
  stage: 'stack' | 'fire' | 'beat';
  /** Hours of dragon's breath it still needs. */
  fire: number;
}

export interface CraftState {
  /** The line made first. */
  star: CraftLine;
  lines: Record<CraftLine, CraftLineState>;
  /** The share of the iron store the makers leave alone. */
  reserve: number;
  /** The biggest band sent raiding this run. */
  band: number;
  /** Dust for each special metal, as the sets it's enough for. */
  dust: Record<Alloy, number>;
  pile: PileState | null;
  art: ArtState;
}

/** Hoard pieces, made when nothing else needs making. */
export interface ArtState {
  on: boolean;
  /** Maker-hours put into the next one. */
  work: number;
  /** Whose turn it is, as a place in ART_KINDS. */
  turn: number;
  /** Pieces on the hoard, by kind. */
  made: Record<ArtId, number>;
}

export function newCraft(): CraftState {
  const line = (): CraftLineState => ({ on: true, auto: true, keep: 0, work: 0 });
  return {
    star: 'kits',
    lines: { kits: line(), gear: line() },
    reserve: TUNING.craft.reserveStart,
    band: 0,
    dust: { mithril: 0, adamantite: 0 },
    pile: null,
    art: { on: true, work: 0, turn: 0, made: { portrait: 0, idol: 0, chalice: 0, copper: 0, silver: 0, gold: 0, platinum: 0 } },
  };
}

export interface RaidState {
  target: string;
  /** Epoch ms it comes back. */
  until: number;
  /** Kobolds who went, and how many of them had gear. */
  sent: number;
  geared: number;
  /** The gear they wore, by grade (`geared` in all). */
  gear: Gear;
  /** How many who went were trained in the pit. */
  trained?: number;
  /** Losses in an even fight (marginLoss). Fixed when it set out, so what happens matches what was shown. */
  lossK?: number;
  /** How outmatched it was: their power ÷ ours. Fixed when it set out too. */
  odds: number;
}

/** Kobolds away on raids: with the dragon, and in the terrors on their own. */
export function raidersOut(state: GameState): number {
  return (state.dragon.raid?.sent ?? 0) + (state.explore.raid?.sent ?? 0);
}

export interface DragonState {
  hatched: boolean;
  /** Epoch ms it hatched. */
  hatchedAt: number;
  /** Cubic paces. */
  size: number;
  /** Why it isn't growing right now, or null when it is. */
  why: 'hungry' | 'hoard' | 'lair' | 'away' | 'resting' | null;
  raid: RaidState | null;
  /** Epoch ms it can raid again. */
  restUntil: number;
  /** Epoch ms each place can be raided again. */
  cooldowns: Record<string, number>;
  /** Raids on each place, ever. */
  raided: Record<string, number>;
  /** Wins at each place this run: each one makes it richer, better defended and slower to rebuild. */
  wins: Record<string, number>;
  /** How the last raid went, for the Dragon tab. */
  lastRaid: LastRaid | null;
  /** The metal the kobolds mix into its meat past Adult (Spiced meat), or none. */
  seasoning: Seasoning;
  /** Hours it has eaten each seasoning since Adult, this run ('none' for plain meat). */
  seasoned: Partial<Record<Seasoning, number>>;
  /** Gem garnish on its meat (Jewelled feasts). */
  garnish: boolean;
  /** Gems it has eaten this run, by kind. */
  eaten: Record<string, number>;
  /** Part of the next gem it's owed. */
  garnishDue: number;
  /** The metal form it took at Elder, or null before. */
  form: MetalId | null;
  /** It has become jewelled this run (jewels are never lost, so it stays). */
  jewelled: boolean;
  /** Its true form at Ancient (plan section 3), or null. */
  trueForm: string | null;
  /** The kind it hatched as (kinds.ts), or null for an ordinary dragon. */
  kind: string | null;
}

export type Seasoning = 'none' | MetalId;

export interface LastRaid {
  target: string;
  /** The place's name, when it was a guarded one (it leaves the list once taken). */
  place?: string;
  at: number;
  /** The place was beaten. If not, the dragon grabbed some loot and ran. */
  won: boolean;
  /** What came home, as text ("2,000 copper, 3 gems"), or '' for nothing. */
  loot: string;
  hurt: boolean;
  sent: number;
  lost: number;
  /** Sets of gear that came home needing mending. */
  damaged?: number;
}

/** One past run, for the Line. */
export interface LineEntry {
  run: number;
  chief: string;
  /** Where the egg settled (absent: the old cave). */
  site?: string;
  /** Biggest the dragon got. */
  size: number;
  days: number;
  /** Milestones first reached in that run. */
  milestones: string[];
  points: number;
  /** The form its dragon took ("Jewelled gold dragon"), if any. */
  form?: string;
  /** Gift ranks it earned. */
  gifts?: string[];
  /** The bloodline it was born with. */
  blood?: Record<string, number>;
  /** The bloodline it passes down: what a warren descended from it starts with. */
  pass?: Record<string, number>;
  /** Its era and generation, and the run it descended from (0: none). */
  era?: number;
  gen?: number;
  parent?: number;
  /** The second run it descends from, when two lines were joined. */
  parent2?: number;
  /** Kobolds it committed to a grand work. */
  work?: { id: string; n: number };
  /** The deepest it got in the Depths. */
  depth?: number;
  /** The age it lived in (absent: the world as it was), and the season of it. */
  age?: AgeId;
  season?: number;
  /** A Depths warren that finished its layer: its children start one below. */
  cleared?: boolean;
  /** Its most storied named kobold. */
  storied?: StoriedKobold;
  /** With an Archive: each named kobold's last few stories. */
  stories?: { name: string; lines: string[] }[];
}

/** The Kogoat's own business, kept from run to run. */
export interface KogoatLegacy {
  /** The run it wandered in (0: not yet). It starts behaving oddly from the run after. */
  foundRun: number;
  /** Burials so far: 0 to 6 (copper, silver, gold, platinum, gems, the hourglass's sand). */
  evolution: number;
  /** Eras the Kogoat of Ages has led a fresh line into (once each). */
  agesUsed: number[];
  /** The last run a secret was reached in: only one per run. */
  secretRun: number;
  /** Its own pile: pieces of each metal, and gems by kind. Not hoard worth. */
  pile: { copper: number; silver: number; gold: number; platinum: number; gems: Record<string, number> };
  /** Worth of gems it's owed: its share of those that came in, less what it took. */
  gemsOwed: number;
}

/** The Kogoat, this run. Times are epoch ms; 0 means not set yet. */
export interface KogoatRun {
  /** The room it's in. */
  room: string;
  moveAt: number;
  takeAt: number;
  lineAt: number;
  /** Buried in its pile until this time, or 0. */
  buriedUntil: number;
  /** When each encounter happens next, by evolution (0 copper ... 4 gems). */
  encounterAt: number[];
  /** The silver stare: 1 while it can stop a death. */
  stare: number;
}

export function newKogoatRun(): KogoatRun {
  return { room: 'lair', moveAt: 0, takeAt: 0, lineAt: 0, buriedUntil: 0, encounterAt: [0, 0, 0, 0, 0], stare: 0 };
}

export function newKogoatLegacy(): KogoatLegacy {
  return {
    foundRun: 0,
    evolution: 0,
    agesUsed: [],
    secretRun: 0,
    pile: { copper: 0, silver: 0, gold: 0, platinum: 0, gems: {} },
    gemsOwed: 0,
  };
}

/** The snails, kept from run to run. */
export interface SnailLegacy {
  /** The run the jar was found (0: not yet). Snails come to every warren after it. */
  jarRun: number;
  /** Share of storable wood and stone the snails leave alone. The player sets it. */
  reserve: number;
}

/** The snails, this run. Times are epoch ms; 0 means not set yet. */
export interface SnailRun {
  n: number;
  /** How many sit in each room. */
  rooms: Record<string, number>;
  breedAt: number;
  shuffleAt: number;
  lineAt: number;
  /** When "the snails have stopped" was last said. */
  heldAt: number;
  /** Said they've stopped multiplying, this run. */
  full: boolean;
}

export function newSnailRun(): SnailRun {
  return { n: 0, rooms: {}, breedAt: 0, shuffleAt: 0, lineAt: 0, heldAt: 0, full: false };
}

export function newSnailLegacy(): SnailLegacy {
  return { jarRun: 0, reserve: TUNING.snails.reserveStart };
}

/** A lore page as found. */
export interface LoreFind {
  run: number;
  era: number;
  dragons: number;
  at: number;
}

/** Keepsakes: special oddities that come along to the next warren. */
export interface Keepsakes {
  /** Picked this run to come along to the next warren. */
  packed: string[];
  /** Came along to this warren. */
  came: string[];
  /** Times each has come along, ever (its level). */
  levels: Record<string, number>;
  /** When the singing stone may hum again. */
  humAt: number;
}

/** '' is the world as it was. The Depths are a site, not one of these. */
export type AgeId = '' | 'dragons';

/** The Age of Dragons, kept from run to run. */
export interface DragonsLegacy {
  /** Contests won, as "season:contest". */
  won: string[];
  /** Dragon kinds bought, to hatch in any age. */
  kinds: string[];
  /** At the send-off: the kind the next egg hatches as ('': an ordinary dragon). */
  hatchAs: string;
}

/** The Age of Dragons, this run. */
export interface MootRun {
  /** Earned by the dragon beating places; only a moot uses it. */
  pride: number;
  /** The moot under way: the contest it settles, and the epoch ms the guests go home. */
  feast: { contest: Contest; until: number } | null;
  /** The named kobold entered in the pageant. */
  entrant: number | null;
  /** Layers of sparkle on the outfit, and maker-hours into the next one. */
  layers: number;
  sewing: number;
  /** Weird things that have happened to the entrant, and the epoch ms of the next (0: not set). */
  weird: string[];
  weirdAt: number;
}

export function newMoot(): MootRun {
  return { pride: 0, feast: null, entrant: null, layers: 0, sewing: 0, weird: [], weirdAt: 0 };
}

/**
 * What carries from run to run: milestones (which set the heirlooms' tiers),
 * the Chieftain's legacy, and the Line of past runs. The per-run counters at
 * the bottom start over with each run.
 */
export type TraitId = 'scales' | 'eyes' | 'claws' | 'backs';

export interface Legacy {
  /** 1 for the first warren. */
  run: number;
  /** Biggest dragon of any run. */
  record: number;
  /** Milestone ids reached, ever. */
  milestones: string[];
  /** Chieftain's legacy: ranks in effect, and points to spend. */
  ranks: Record<string, number>;
  /** Ranks bought this run, which take effect from the next warren. */
  bought: Record<string, number>;
  points: number;
  line: LineEntry[];
  /** This run's challenge, if one was picked. */
  challenge: { id: string; status: 'on' | 'done' | 'failed' } | null;
  /** Run gates passed (see TUNING.legacy.runGates): how many new runs were opened the hard way. */
  gate: number;
  /** Each heirloom's tier in effect this run. It rises by at most one a run, while it has milestones to show for it. */
  heirTiers: Record<string, number>;
  kogoat: KogoatLegacy;
  keepsakes: Keepsakes;
  snails: SnailLegacy;
  /** The shop of ages: items earned (they show on their shelf) and items bought (kept for good). */
  shopEarned: string[];
  shopBought: string[];
  /** Challenges: the run each was first done in, and those tried and not done. */
  challengeRuns: Record<string, number>;
  challengeTried: string[];
  /** Kobold trait levels bought (lasting; in effect from the next warren). */
  traits: Partial<Record<TraitId, number>>;
  /** Trait levels in effect for this warren. */
  traitsNow: Partial<Record<TraitId, number>>;
  /** Free trait levels given to old saves (one a depth finished before traits). */
  traitGift: number;
  dragons: DragonsLegacy;
  // ---- this run ----
  peakKobolds: number;
  /** The biggest the hoard got this run (worth before shine): the run's cesrium comes from it. */
  peakHoard: number;
  /** The Depths: kobolds set aside this run as the founding band for the layer below. */
  founders: number;
  /** Places beaten at least once this run. */
  beaten: string[];
  /** Surface places the kobolds know the way to, kept for every later warren. */
  found: string[];
  /** Milestones first reached this run. */
  reached: string[];
  /** Things that have happened in any run that open later projects (e.g. 'gem-vein': a gem vein was worked). */
  seen: string[];
  /** Dragon forms (metal ids, 'jewelled') that have ever appeared. */
  bestiary: string[];
  /** Forms in the bestiary before this run began: their Dragon-taught projects are in this run's tree. */
  taught: string[];
  /** Lore pages found, kept for good: the run, era and dragons raised when each was found. */
  lore: Record<string, LoreFind>;
  /** Gift ranks earned this run (gift ids), for the send-off. */
  earned: string[];
  /** This warren's bloodline: gift ranks carried down from its ancestors. */
  bloodline: Record<string, number>;
  /** At the send-off: the gift the line keeps a rank of (null: none), and the one it lets go if it's full. */
  keep: string | null;
  drop: string | null;
  /** This warren's era and generation (0 and 0 for the first warren, before the eras). */
  era: number;
  gen: number;
  /** The run this warren descends from (0: none, a fresh line). */
  parent: number;
  /** The second run it descends from, when two lines were joined (0: none). */
  parent2: number;
  /** The cracked hourglass is on the hoard (from the ancient keep): new warrens can descend from any past one. Kept for good. */
  hourglass: boolean;
  /** At the send-off: the past run the next warren descends from (0: this one; -1: from the beginning). */
  ancestor: number;
  /** At the send-off: the era the Kogoat of Ages leads a fresh line into (0: it doesn't). */
  agesEra: number;
  /** At the send-off: the run the next warren's line joins with (0: none; this run's number: this warren). */
  join: number;
  /** At the send-off, joining: the traits picked to fill the slots (null: the highest ranks). */
  joinKeep: string[] | null;
  /** Where this warren's egg settled, and where the next one will (picked at the send-off). */
  site: string;
  nextSite: string;
  /** The age this warren is in, and the one the next egg goes to (picked at the send-off). */
  age: AgeId;
  nextAge: AgeId;
  /** In the Age of Dragons: the season this warren plays (0 elsewhere). */
  season: number;
  /** At the send-off: the adaptation the line keeps a rank of, and the one it lets go if it's full. */
  keepAdapt: string | null;
  dropAdapt: string | null;
  /** Grand works started, by work id: kept for good, across every line. */
  works: Record<string, WorkProgress>;
  /** Kobolds this warren has committed to its era's grand work: they eat from its greens until the send-off. */
  committed: number;
  /** How deep this warren is in the Depths (0: on the surface). */
  depth: number;
  /** Exploring points toward the next stair down, and whether it's found, at this depth. */
  stairPts: number;
  stairFound: boolean;
  /** Share of the kobolds' loads that carries stores instead of the hoard when moving down (0 to 0.5). */
  carryStores: number;
  /** Depths finished ever, by any warren: each is a relic. Kept for good. */
  relics: number[];
}

/** A grand work under way or finished. */
export interface WorkProgress {
  /** The era building it. */
  era: number;
  /** Each warren's share, under its banner. */
  shares: { run: number; chief: string; n: number }[];
  /** The run that finished it (0: not yet). It works from the warren after. */
  doneRun: number;
}

export function newLegacy(): Legacy {
  return {
    run: 1,
    record: 0,
    milestones: [],
    ranks: {},
    bought: {},
    points: 0,
    line: [],
    challenge: null,
    gate: 0,
    heirTiers: {},
    kogoat: newKogoatLegacy(),
    keepsakes: { packed: [], came: [], levels: {}, humAt: 0 },
    snails: newSnailLegacy(),
    shopEarned: [],
    shopBought: [],
    challengeRuns: {},
    challengeTried: [],
    traits: {},
    traitsNow: {},
    traitGift: 0,
    dragons: { won: [], kinds: [], hatchAs: '' },
    peakKobolds: 0,
    peakHoard: 0,
    founders: 0,
    beaten: [],
    found: ['farmstead', 'hamlet', 'village'],
    reached: [],
    seen: [],
    bestiary: [],
    taught: [],
    lore: {},
    earned: [],
    bloodline: {},
    keep: null,
    drop: null,
    era: 0,
    gen: 0,
    parent: 0,
    parent2: 0,
    hourglass: false,
    ancestor: 0,
    agesEra: 0,
    join: 0,
    joinKeep: null,
    site: 'old-cave',
    nextSite: 'old-cave',
    age: '',
    nextAge: '',
    season: 0,
    keepAdapt: null,
    dropAdapt: null,
    works: {},
    committed: 0,
    depth: 0,
    stairPts: 0,
    stairFound: false,
    carryStores: 0.25,
    relics: [],
  };
}

export interface RoomState {
  size: number;
  /** Epoch ms a new or swapped room starts working. */
  refit?: number;
  /** How many work rooms past the starting ones it was dug as (0 for the shallow ones): its steps deeper, before what takes steps off. */
  deep?: number;
  /** The trading post's swap: what it sells and what it buys. */
  trade?: { from: ResourceId; to: ResourceId };
}

export interface GameState {
  res: Record<ResourceId, number>;
  gems: Record<string, number>;
  /** Lifetime worth added to the hoard. */
  totalEarned: number;
  /** Kobolds with nothing to do. */
  idle: number;
  /** Crowd kobolds in each room (named kobolds are counted on their own). */
  crews: Record<string, number>;
  /** Where newcomers go: 'auto', 'idle' or a room id. */
  newcomer: string;
  /** The warren's rooms. Work rooms are here only while they hold a slot. */
  rooms: Record<string, RoomState>;
  discoveries: Discovery[];
  nextDiscoveryId: number;
  /** Exploring: points toward the next discovery, discoveries made, and all the explorers have brought home. */
  explore: {
    points: number;
    found: number;
    brought: Partial<Record<ResourceId, number>>;
    /** Guarded places found and not taken yet. */
    guarded: Guarded[];
    /** Secrets left to snoop out in a terror, how many have been, and what the last one was. */
    secrets: { terror: number; left: number; found: number; kind?: GuardedKind } | null;
    /** The kobolds' own raid on a guarded place, under way (terror-raids.ts), and how the last one went. */
    raid: RaidState | null;
    lastRaid: LastRaid | null;
  };
  /** Artifacts on the hoard this run. */
  artifacts: Artifact[];
  named: NamedKobold[];
  nextNamedId: number;
  /** The workshop's settings and work under way. */
  craft: CraftState;
  kits: number;
  /** Kobold eggs kept warm in the den until a bed is free (eggs.ts). */
  eggs: number;
  /** Lantern oil, in the Depths. */
  oil: number;
  /** Sets of war gear ready to wear. The best are worn first. */
  gear: Gear;
  /** The Depths: when something next comes up out of the dark, whether the drums have been heard, and its strength (fixed when they are; 0 before). */
  deepRaid: { at: number; warned: boolean; strength: number };
  /** Gear damaged in a fight, by grade: it sits out until the makers mend it. `work` is maker-hours into the next mend. */
  mending: { sets: Gear; work: number };
  /** Kobolds the training pit has trained: they fight ×combat.trained as hard. */
  trained: number;
  /** The warren has reached TUNING.newRooms.clutchAt kobolds this run: kobolds lay eggs of their own, and the nursery can be built. */
  clutch: boolean;
  dragon: DragonState;
  research: { done: string[]; current: { id: string; need: number; have: number } | null; banked: number };
  chief: Chief | null;
  chronicle: ChronicleEntry[];
  oddities: Record<string, { count: number; firstAt: number }>;
  /** Colony sites found, and the colonies founded on them. */
  colonies: {
    sites: ColonySite[];
    /** Discoveries since the last site, for bad-luck protection. */
    misses: number;
    nextId: number;
  };
  /** The fear wall: every way a kobold has died, by cause. */
  fears: Record<string, FearRecord>;
  /** Kobolds lost, ever, and the clock toward the next lab mishap. */
  losses: { died: number; mishapAcc: number };
  /** The clock toward each room's next work story. */
  stories: Record<string, number>;
  /** Crowd kobolds asking for an empty bench or warden's seat, by seat. */
  candidates: Record<string, Candidate[]>;
  arrivalProgress: number;
  lastTick: number;
  createdAt: number;
  settings: Settings;
  seed: number;
  legacy: Legacy;
  /** The Kogoat this run (only does anything once it's behaving oddly). */
  kogoat: KogoatRun;
  /** Pride and moots, in the Age of Dragons. */
  moot: MootRun;
  /** The snails this run (none until the run after the jar is found). */
  snails: SnailRun;
  /** Evolutions not yet shown in their window: what the dragon became and what was gained. */
  evolved: Evolution[];
  /** Rooms whose "first worker" line has been told this run (the chronicle only keeps the last lines, so it can't be asked). */
  told: string[];
  /** The last happening, so the next one isn't the same (kept across reloads). */
  lastHappening: string;
}

export interface Evolution {
  title: string;
  gains: string[];
}

export function newDragon(): DragonState {
  return {
    hatched: false,
    hatchedAt: 0,
    size: 0,
    why: null,
    raid: null,
    restUntil: 0,
    cooldowns: {},
    raided: {},
    wins: {},
    lastRaid: null,
    seasoning: 'none',
    seasoned: {},
    garnish: false,
    eaten: {},
    garnishDue: 0,
    form: null,
    jewelled: false,
    trueForm: null,
    kind: null,
  };
}

export function emptyRes(): Record<ResourceId, number> {
  return { copper: 0, silver: 0, gold: 0, platinum: 0, wood: 0, stone: 0, iron: 0, greens: 0, meat: 0 };
}

export function newGame(now: number): GameState {
  const rooms: Record<string, RoomState> = {};
  for (const r of ROOMS)
    if (!r.needs && !r.site)
      rooms[r.id] = {
        size:
          r.id === 'lair' ? TUNING.lairStart : r.id === 'den' ? TUNING.denStart : r.id === 'fields' ? TUNING.fieldsStart : TUNING.roomStart,
      };
  return {
    res: { ...emptyRes(), ...TUNING.startStock },
    gems: {},
    totalEarned: 0,
    idle: 0,
    crews: {},
    newcomer: 'auto',
    rooms,
    discoveries: [],
    nextDiscoveryId: 1,
    explore: { points: 0, found: 0, brought: {}, guarded: [], secrets: null, raid: null, lastRaid: null },
    artifacts: [],
    named: [],
    nextNamedId: 1,
    craft: newCraft(),
    kits: 0,
    eggs: 0,
    oil: 0,
    gear: noGear(),
    mending: { sets: noGear(), work: 0 },
    deepRaid: { at: 0, warned: false, strength: 0 },
    trained: 0,
    clutch: false,
    dragon: newDragon(),
    research: { done: [], current: null, banked: 0 },
    chief: null,
    chronicle: [],
    oddities: {},
    colonies: { sites: [], misses: 0, nextId: 1 },
    fears: {},
    losses: { died: 0, mishapAcc: 0 },
    stories: {},
    candidates: {},
    arrivalProgress: 0,
    lastTick: now,
    createdAt: now,
    settings: { motion: 'normal', goal: true, skew: 0, debugTime: { sped: 0, skipped: 0, since: now }, debug: false },
    seed: now % 2_147_483_647 || 1,
    legacy: newLegacy(),
    kogoat: newKogoatRun(),
    moot: newMoot(),
    snails: newSnailRun(),
    evolved: [],
    told: [],
    lastHappening: '',
  };
}

/** The game's own dice: a small seeded generator kept in the save. */
export function rng(state: GameState): () => number {
  return () => {
    let t = (state.seed = (state.seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** One crowd kobold leaves: an idle one, else one from the biggest crew. False if there's nobody. */
export function takeFromCrowd(state: GameState): boolean {
  if (state.idle >= 1) {
    state.idle -= 1;
    return true;
  }
  let best = '';
  let most = 0;
  for (const [room, n] of Object.entries(state.crews))
    if (n >= 1 && n > most) {
      best = room;
      most = n;
    }
  if (!best) return false;
  state.crews[best] = most - 1;
  return true;
}

export function addChronicle(state: GameState, t: number, text: string) {
  state.chronicle.push({ t, text });
  if (state.chronicle.length > CHRONICLE_MAX) state.chronicle.splice(0, state.chronicle.length - CHRONICLE_MAX);
}

export const DEPTHS = 'depths';

/** How deep this warren is (0 on the surface). */
export function depthOf(state: GameState): number {
  return state.legacy.site === DEPTHS ? Math.max(1, state.legacy.depth) : 0;
}

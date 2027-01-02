// Versioned saves.
//
// A save on disk looks like { version: N, savedAt: <ms>, state: {...} }.
// When the shape of GameState changes in a way `normalize` can't paper over:
//   1. bump SAVE_VERSION
//   2. add MIGRATIONS[oldVersion] that turns an oldVersion state into the next one
//   3. add a test in tests/save.test.ts with a real old save
// Adding a new optional field, room or resource does NOT need a migration;
// `normalize` fills in defaults.

import type { Chief } from './chief';
import { ART_IDS, ART_KINDS } from './art';
import { perkDef } from './perks';
import { type Focus, FOCUSES, SITE_KINDS } from './colony-sites';
import { DISCOVERY_KINDS, GEMS, METALS, RESOURCES, ROOMS, roomDef } from './data';
import { CREW_CAPS, inRoom, TRADE_GOODS } from './rooms';
import { loadSubrooms } from './room-actions';
import { roomOpen } from './named';
import { isAdaptation, maxAdaptRank, SITES, TRUE_FORMS, type AdaptationId } from './sites';
import { isGift, maxGiftRank } from './forms';
import { keepsakeDef } from './keepsakes';
import { lorePage } from './lore';
import { RESEARCH } from './research';
import { CHALLENGES, HEIRLOOMS, MILESTONES } from './heirlooms';
import { snapReserve } from './craft';
import { TUNING } from './tuning';
import {
  ALLOYS,
  countGear,
  type Gear,
  GRADES,
  noGear,
  type Guarded,
  type GuardedKind,
  type LastRaid,
  type RaidState,
  CHRONICLE_MAX,
  emptyRes,
  newGame,
  newCraft,
  newKogoatRun,
  newLegacy,
  type CraftState,
  type DragonState,
  type GameState,
  type Legacy,
  type NamedKobold,
  type ColonySite,
  type Seasoning,
  type LineEntry,
  type LoreFind,
  type MootRun,
  type RoomState,
  type WorkProgress,
  type TraitId,
} from './state';
import { kindDef } from './kinds';
import { WEIRD } from './pageant';
import { CONTESTS } from './rivals';
import { workDef } from './works';

/** MIGRATIONS[v] upgrades a state at version v to version v + 1. */
export type Migration = (state: unknown) => unknown;

export const SAVE_VERSION = 5;
export const SAVE_KEY = 'idle-hoard.save';
export const BACKUP_KEY = 'idle-hoard.save.backup';
export const UNREADABLE_KEY = 'idle-hoard.save.unreadable';

export interface SaveFile {
  version: number;
  savedAt: number;
  state: unknown;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
/** A plain object read from the save, or null if `v` isn't one. */
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** `v` as a plain object, or an empty one if it isn't. */
const obj = (v: unknown): Record<string, unknown> => (isObj(v) ? v : {});
/** Whether `v` is one of `list`'s values. */
const oneOf = <T>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v);
/** `v` if it's a string, else ''. */
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The plain objects in a list, or none when it isn't a list. */
const objs = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);

/**
 * Version 4 rebuilt the game around rooms that fill up while you're away,
 * food, discoveries, a tech tree and a dragon that grows without stages.
 * Older games start over (only the settings are kept); the old save is kept
 * as a backup.
 */
const startOver: Migration = (s) => ({ settings: obj(s).settings });

/**
 * Version 5: work rooms start at 30 paces (room for 3) instead of 20. Any
 * work room still smaller than that is raised to it, so a run in progress
 * gets the bigger start too.
 */
const biggerStartRooms: Migration = (s) => {
  const rooms = obj(s).rooms;
  if (!isObj(rooms)) return s;
  for (const [id, r] of Object.entries(rooms)) {
    if (id === 'den' || id === 'lair' || !isObj(r)) continue;
    if (typeof r.size === 'number' && r.size < TUNING.roomStart) r.size = TUNING.roomStart;
  }
  return s;
};

export const MIGRATIONS: Record<number, Migration> = {
  1: startOver,
  2: startOver,
  3: startOver,
  4: biggerStartRooms,
};

/**
 * Minimal key/value store, so the desktop app can swap in file storage.
 * `set` returns false when the value couldn't be kept (storage full or
 * blocked). A store that writes in the background (the desktop app's files)
 * returns true once the write is queued and reports a later failure itself.
 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): boolean;
  /** Drop a key. Optional: only needed for the browser's own backups. */
  remove?(key: string): void;
  /** True when the store keeps its own backups of the save (the desktop app's files do). */
  keepsBackups?: boolean;
}

export const browserStore: KeyValueStore = {
  get(key) {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (!globalThis.localStorage) return false;
      globalThis.localStorage.setItem(key, value);
      return true;
    } catch {
      // storage full or blocked: the caller tells the player
      return false;
    }
  },
  remove(key) {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // blocked storage: nothing to remove
    }
  },
};

export class SaveError extends Error {}

export function migrate(
  state: unknown,
  fromVersion: number,
  toVersion = SAVE_VERSION,
  migrations: Record<number, Migration> = MIGRATIONS,
): unknown {
  if (!Number.isInteger(fromVersion) || fromVersion < 1) throw new SaveError(`Bad save version: ${fromVersion}`);
  if (fromVersion > toVersion)
    throw new SaveError(`This save is from a newer version of the game (v${fromVersion}). Update the game to load it.`);
  let s = state;
  for (let v = fromVersion; v < toVersion; v++) {
    const m = migrations[v];
    if (!m) throw new SaveError(`No migration from save version ${v}`);
    s = m(s);
  }
  return s;
}

/** A bloodline: gift ranks, unknown gifts dropped, ranks capped. */
function gifts(v: unknown): Record<string, number> {
  return Object.fromEntries(
    Object.entries(normalizeCounts(v))
      .filter(([g]) => isGift(g) || isAdaptation(g))
      .map(([g, r]) => [g, Math.min(isGift(g) ? maxGiftRank(g) : maxAdaptRank(g as AdaptationId), r)]),
  );
}

function normalizeChief(v: unknown): Chief | null {
  const c = obj(v);
  if (typeof c.name !== 'string' || !c.name.trim()) return null;
  // older saves also hold the habits the Chief used to pick up; those are dropped
  return { name: c.name.trim().slice(0, 24) };
}

/** Amounts that can be fractional (resources), dropping anything not a positive number. */
function normalizeAmounts(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(obj(v))) if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[k] = n;
  return out;
}

const GUARDED_KINDS: GuardedKind[] = ['ruin', 'vault', 'vein'];

function normalizeSecrets(v: unknown): GameState['explore']['secrets'] {
  const x = obj(v);
  const terror = Math.floor(num(x.terror, 0));
  if (terror < 1) return null;
  return {
    terror,
    left: Math.floor(num(x.left, 0)),
    found: Math.floor(num(x.found, 0)),
    ...(oneOf(GUARDED_KINDS, x.kind) ? { kind: x.kind } : {}),
  };
}

function normalizeCounts(v: unknown, keepZero = false): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(obj(v))) {
    const x = Math.floor(num(n, 0));
    if (x > 0 || (keepZero && typeof n === 'number')) out[k] = x;
  }
  return out;
}

const WHY = ['hungry', 'hoard', 'lair', 'away', 'resting'] as const;
const SEASONINGS: Seasoning[] = ['none', 'copper', 'silver', 'gold', 'platinum'];
const SITE_IDS = SITES.map((x) => x.id);
const TRUE_FORM_IDS = TRUE_FORMS.map((f) => f.id);

/**
 * A colony's primary and secondary. Older saves had three focuses: food
 * becomes greens then meat; stone and wood becomes wood then stone at the
 * fungal forest and stone then wood elsewhere; metals becomes copper then stone.
 */
function colonyFocus(kind: string, focus: unknown, second: unknown): { focus: Focus; second: Focus } {
  const ok = (f: unknown): f is Focus => FOCUSES.some((x) => x.id === f);
  if (ok(focus) && ok(second) && focus !== second) return { focus, second };
  if (focus === 'build') return kind === 'fungal-forest' ? { focus: 'wood', second: 'stone' } : { focus: 'stone', second: 'wood' };
  if (focus === 'metals') return { focus: 'copper', second: 'stone' };
  if (ok(focus)) return { focus, second: focus === 'greens' ? 'meat' : 'greens' };
  return { focus: 'greens', second: 'meat' };
}

function normalizeColonies(v: unknown): GameState['colonies'] {
  const c = obj(v);
  const used = new Set<number>();
  const sites = objs(c.sites)
    .filter((x) => typeof x.kind === 'string' && SITE_KINDS.some((k) => k.id === x.kind))
    .map((x, i): ColonySite => {
      const kind = str(x.kind);
      let id = Math.floor(num(x.id, i + 1));
      while (used.has(id)) id++;
      used.add(id);
      const col = isObj(x.colony) ? x.colony : null;
      return {
        id,
        kind,
        foundAt: num(x.foundAt, 0),
        colony: col
          ? {
              ...colonyFocus(kind, col.focus, col.second),
              pop: Math.max(0, num(col.pop, 0)),
              foundedAt: num(col.foundedAt, 0),
              sent: Math.min(1, num(col.sent, 0)),
            }
          : null,
      };
    });
  return {
    sites,
    misses: Math.max(0, Math.floor(num(c.misses, 0))),
    nextId: Math.max(Math.floor(num(c.nextId, 1)), ...sites.map((x: ColonySite) => x.id + 1), 1),
  };
}

/** A Line entry's storied kobold and archived stories. */
function normalizeStoried(e: Record<string, unknown>): Pick<LineEntry, 'storied' | 'stories'> {
  const out: Pick<LineEntry, 'storied' | 'stories'> = {};
  const k = obj(e.storied);
  if (typeof k.name === 'string')
    out.storied = {
      name: k.name.slice(0, 24),
      title: typeof k.title === 'string' ? k.title.slice(0, 40) : '',
      look: Math.floor(num(k.look, 0)) % 6,
      room: typeof k.room === 'string' ? k.room : '',
      line: typeof k.line === 'string' ? k.line.slice(0, 24) : k.name.slice(0, 24),
      depth: Math.max(0, Math.floor(num(k.depth, 0))),
    };
  if (Array.isArray(e.stories))
    out.stories = objs(e.stories)
      .filter((x) => typeof x.name === 'string')
      .map((x) => ({ name: str(x.name).slice(0, 60), lines: strs(x.lines).slice(-TUNING.legacy.archiveStories) }));
  return out;
}

function normalizeNamed(v: unknown): NamedKobold[] {
  const used = new Set<number>();
  return objs(v)
    .filter((k) => typeof k.name === 'string')
    .map((k, i): NamedKobold => {
      const kin = obj(k.kin);
      let id = Math.floor(num(k.id, i + 1));
      while (used.has(id)) id++;
      used.add(id);
      return {
        id,
        name: String(k.name).slice(0, 24),
        title: typeof k.title === 'string' ? k.title : '',
        room: typeof k.room === 'string' ? k.room : 'idle',
        hours: num(k.hours, 0),
        elderSince: typeof k.elderSince === 'number' && Number.isFinite(k.elderSince) ? k.elderSince : null,
        look: Math.floor(num(k.look, 0)) % 6,
        traits: strs(k.traits),
        perks: strs(k.perks, (x) => !!perkDef(x)),
        offer: strs(k.offer, (x) => !!perkDef(x)),
        ...(typeof kin.line === 'string'
          ? { kin: { line: kin.line.slice(0, 24), depth: Math.max(0, Math.floor(num(kin.depth, 0))) } }
          : {}),
        history: objs(k.history)
          .filter((h) => typeof h.text === 'string')
          .map((h) => ({ t: num(h.t, 0), text: str(h.text) }))
          .slice(-30),
      };
    });
}

const strs = (v: unknown, ok: (x: string) => boolean = () => true): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && ok(x)) : [];

function normalizeLegacy(v: unknown): Legacy {
  const l = obj(v);
  const base = newLegacy();
  const known = (x: string) => MILESTONES.some((m) => m.id === x);
  const ranks: Record<string, number> = {};
  for (const [k, n] of Object.entries(obj(l.ranks))) if (k in TUNING.boosts) ranks[k] = Math.floor(num(n, 0));
  const bought: Record<string, number> = {};
  for (const [k, n] of Object.entries(obj(l.bought))) if (k in TUNING.boosts) bought[k] = Math.floor(num(n, 0));
  const c = obj(l.challenge);
  const line: LineEntry[] = objs(l.line)
    .map((e) => ({
      run: Math.floor(num(e.run, 1)),
      chief: typeof e.chief === 'string' ? e.chief.slice(0, 24) : 'The Chief',
      size: num(e.size, 0),
      days: num(e.days, 0),
      milestones: strs(e.milestones, known),
      points: num(e.points, 0),
      ...(typeof e.form === 'string' ? { form: e.form.slice(0, 40) } : {}),
      ...(Array.isArray(e.gifts) ? { gifts: strs(e.gifts) } : {}),
      ...(isObj(e.blood) ? { blood: gifts(e.blood) } : {}),
      ...(isObj(e.pass) ? { pass: gifts(e.pass) } : {}),
      ...(typeof e.site === 'string' && SITES.some((x) => x.id === e.site) ? { site: e.site } : {}),
      ...(typeof e.era === 'number'
        ? {
            era: Math.max(0, Math.floor(e.era)),
            gen: Math.max(0, Math.floor(num(e.gen, 1))),
            parent: Math.max(0, Math.floor(num(e.parent, 0))),
          }
        : {}),
      ...(num(e.parent2, 0) > 0 ? { parent2: Math.floor(num(e.parent2, 0)) } : {}),
      ...(num(e.depth, 0) > 0 ? { depth: Math.floor(num(e.depth, 0)) } : {}),
      ...(e.cleared === true ? { cleared: true } : {}),
      ...(e.age === 'dragons' ? { age: 'dragons' as const, season: Math.max(1, Math.floor(num(e.season, 1))) } : {}),
      ...(typeof obj(e.work).id === 'string' && workDef(str(obj(e.work).id))
        ? { work: { id: str(obj(e.work).id), n: Math.max(0, Math.floor(num(obj(e.work).n, 0))) } }
        : {}),
      ...normalizeStoried(e),
    }))
    .slice(-TUNING.legacy.lineMax);
  // saves from before eras: every past warren and this one are era 1, one generation after another (up to the last), each from the one before
  let g = 0;
  let prev = 0;
  for (const e of line) {
    if (e.era === undefined) {
      g = Math.min(TUNING.legacy.generationsPerEra, g + 1);
      e.era = 1;
      e.gen = g;
      e.parent = prev;
    } else g = e.gen ?? g;
    prev = e.run;
  }
  const last = line[line.length - 1];
  const here =
    typeof l.era === 'number'
      ? {
          era: Math.max(0, Math.floor(l.era)),
          gen: Math.max(0, Math.floor(num(l.gen, 0))),
          parent: Math.max(0, Math.floor(num(l.parent, 0))),
        }
      : last
        ? { era: 1, gen: Math.min(TUNING.legacy.generationsPerEra, (last.gen ?? 0) + 1), parent: last.run }
        : { era: 0, gen: 0, parent: 0 };
  return {
    ...here,
    hourglass: l.hourglass === true,
    // -1 is a fresh line ("from the beginning"), so this one may be negative
    ancestor: typeof l.ancestor === 'number' && Number.isFinite(l.ancestor) ? Math.max(-1, Math.floor(l.ancestor)) : 0,
    agesEra: Math.max(0, Math.floor(num(l.agesEra, 0))),
    parent2: Math.max(0, Math.floor(num(l.parent2, 0))),
    join: Math.max(0, Math.floor(num(l.join, 0))),
    joinKeep: Array.isArray(l.joinKeep) ? strs(l.joinKeep).filter((x) => isGift(x) || isAdaptation(x)) : null,
    run: Math.max(1, Math.floor(num(l.run, 1))),
    record: num(l.record, 0),
    milestones: [...new Set(strs(l.milestones, known))],
    ranks,
    bought,
    points: num(l.points, 0),
    line,
    challenge:
      typeof c.id === 'string' && CHALLENGES.some((x) => x.id === c.id)
        ? { id: c.id, status: c.status === 'done' || c.status === 'failed' ? c.status : 'on' }
        : null,
    // older saves: one gate per run already started
    gate: Math.max(0, Math.min(TUNING.legacy.runGates.length, Math.floor(num(l.gate, Math.max(1, Math.floor(num(l.run, 1))) - 1)))),
    peakKobolds: Math.floor(num(l.peakKobolds, base.peakKobolds)),
    peakHoard: Math.max(0, num(l.peakHoard, 0)),
    founders: Math.max(0, Math.floor(num(l.founders, 0))),
    // older saves: a warren that ever finished a depth had the Depths' research in reach, so it counts as earned
    shopEarned: [
      ...new Set(
        Array.isArray(l.shopEarned)
          ? strs(l.shopEarned)
          : Array.isArray(l.relics) && l.relics.length
            ? ['brood-keeping', 'deep-tactics']
            : [],
      ),
    ],
    shopBought: [...new Set(strs(l.shopBought))],
    challengeRuns: Object.fromEntries(
      Object.entries(l.challengeRuns && typeof l.challengeRuns === 'object' ? (l.challengeRuns as Record<string, unknown>) : {}).map(
        ([k, v]) => [k, Math.max(0, Math.floor(num(v, 0)))],
      ),
    ),
    challengeTried: [...new Set(strs(l.challengeTried))],
    traits: traitLevels(l.traits),
    traitsNow: traitLevels(l.traitsNow),
    // saves from before traits: one free level for each depth already finished
    traitGift:
      l.traits && typeof l.traits === 'object'
        ? Math.max(0, Math.floor(num(l.traitGift, 0)))
        : Array.isArray(l.relics)
          ? new Set(l.relics).size
          : 0,
    beaten: strs(l.beaten),
    // older saves: the first three, and every place already beaten or won a milestone at
    found: Array.isArray(l.found)
      ? [...new Set(strs(l.found))]
      : [
          ...new Set([
            ...base.found,
            ...strs(l.beaten),
            ...strs(l.milestones)
              .filter((m) => m.startsWith('raid:'))
              .map((m) => m.slice(5)),
          ]),
        ],
    reached: strs(l.reached, known),
    heirTiers: normalizeHeirTiers(l, known),
    kogoat: normalizeKogoatLegacy(l.kogoat),
    keepsakes: normalizeKeepsakes(l.keepsakes),
    snails: normalizeSnailLegacy(l.snails),
    seen: [...new Set(strs(l.seen))],
    bestiary: [...new Set(strs(l.bestiary))],
    // older saves: forms seen before this run can't be told apart from this run's, so count them all
    taught: [...new Set(strs(Array.isArray(l.taught) ? l.taught : l.bestiary))],
    lore: normalizeLore(l.lore),
    earned: [...new Set(strs(l.earned).filter((x) => isGift(x) || isAdaptation(x)))],
    bloodline: gifts(l.bloodline),
    keep: typeof l.keep === 'string' && isGift(l.keep) ? l.keep : null,
    drop: typeof l.drop === 'string' && isGift(l.drop) ? l.drop : null,
    keepAdapt: typeof l.keepAdapt === 'string' && isAdaptation(l.keepAdapt) ? l.keepAdapt : null,
    dropAdapt: typeof l.dropAdapt === 'string' && isAdaptation(l.dropAdapt) ? l.dropAdapt : null,
    site: oneOf(SITE_IDS, l.site) ? l.site : 'old-cave',
    nextSite: oneOf(SITE_IDS, l.nextSite) ? l.nextSite : 'old-cave',
    // an age on the surface: the Depths are their own
    ...(l.age === 'dragons' && l.site !== 'depths'
      ? { age: 'dragons' as const, season: Math.max(1, Math.floor(num(l.season, 1))) }
      : { age: '' as const, season: 0 }),
    nextAge: l.nextAge === 'dragons' ? 'dragons' : '',
    dragons: {
      won: [...new Set(strs(obj(l.dragons).won, isContest))],
      kinds: strs(obj(l.dragons).kinds, (x) => !!kindDef(x)),
      hatchAs: kindDef(str(obj(l.dragons).hatchAs))?.id ?? '',
    },
    works: normalizeWorks(l.works),
    committed: Math.max(0, Math.floor(num(l.committed, 0))),
    depth: l.site === 'depths' ? Math.max(1, Math.floor(num(l.depth, 1))) : 0,
    stairPts: Math.max(0, num(l.stairPts, 0)),
    stairFound: l.stairFound === true,
    carryStores: Math.max(0, Math.min(0.5, num(l.carryStores, base.carryStores))),
    relics: [
      ...new Set((Array.isArray(l.relics) ? l.relics : []).map((x: unknown) => Math.floor(num(x, 0))).filter((x: number) => x > 0)),
    ].sort((a, b) => a - b),
  };
}

/** "3:warren": a contest that exists, in a season. */
function isContest(x: string): boolean {
  const [season, c, ...rest] = x.split(':');
  return !rest.length && /^[1-9]\d*$/.test(season ?? '') && oneOf(CONTESTS, c);
}

function normalizeMoot(v: unknown): MootRun {
  const m = obj(v);
  const f = obj(m.feast);
  return {
    pride: Math.max(0, Math.floor(num(m.pride, 0))),
    feast: oneOf(CONTESTS, f.contest) ? { contest: f.contest, until: num(f.until, 0) } : null,
    entrant: typeof m.entrant === 'number' && Number.isFinite(m.entrant) ? m.entrant : null,
    layers: Math.max(0, Math.floor(num(m.layers, 0))),
    sewing: Math.max(0, num(m.sewing, 0)),
    weird: [...new Set(strs(m.weird, (x) => WEIRD.some((w) => w.id === x)))],
    weirdAt: num(m.weirdAt, 0),
  };
}

/** Grand works: only works that exist, with whole shares. */
function normalizeWorks(v: unknown): Record<string, WorkProgress> {
  const out: Record<string, WorkProgress> = {};
  for (const [id, r] of Object.entries(obj(v))) {
    if (!workDef(id)) continue;
    const w = obj(r);
    const shares = objs(w.shares).map((x) => ({
      run: Math.max(1, Math.floor(num(x.run, 1))),
      chief: typeof x.chief === 'string' ? x.chief.slice(0, 24) : 'The Chief',
      n: Math.max(0, Math.floor(num(x.n, 0))),
    }));
    out[id] = { era: Math.max(1, Math.floor(num(w.era, 1))), shares, doneRun: Math.max(0, Math.floor(num(w.doneRun, 0))) };
  }
  return out;
}

/** Lore pages found: only pages that exist. */
function normalizeLore(v: unknown): Record<string, LoreFind> {
  const out: Record<string, LoreFind> = {};
  for (const [id, r] of Object.entries(obj(v))) {
    if (!lorePage(id)) continue;
    const x = obj(r);
    out[id] = {
      run: Math.max(1, Math.floor(num(x.run, 1))),
      era: Math.max(0, Math.floor(num(x.era, 0))),
      dragons: Math.max(1, Math.floor(num(x.dragons, 1))),
      at: num(x.at, 0),
    };
  }
  return out;
}

/** Older saves had no stored tiers: they keep what the milestones from earlier runs gave. */
function normalizeHeirTiers(l: Record<string, unknown>, known: (x: string) => boolean): Record<string, number> {
  const out: Record<string, number> = {};
  if (isObj(l.heirTiers)) {
    const tiers = l.heirTiers;
    for (const h of HEIRLOOMS) {
      const n = Math.max(0, Math.min(4, Math.floor(num(tiers[h.id], 0))));
      if (n) out[h.id] = n;
    }
    return out;
  }
  const reached = new Set(strs(l.reached, known));
  for (const h of HEIRLOOMS) {
    const n = Math.min(
      4,
      strs(l.milestones, known).filter((m) => !reached.has(m) && MILESTONES.find((x) => x.id === m)?.track === h.track).length,
    );
    if (n) out[h.id] = n;
  }
  return out;
}

function normalizeKogoatLegacy(v: unknown): Legacy['kogoat'] {
  const k = obj(v);
  const p = obj(k.pile);
  return {
    foundRun: Math.max(0, Math.floor(num(k.foundRun, 0))),
    evolution: Math.max(0, Math.min(6, Math.floor(num(k.evolution, 0)))),
    agesUsed: [
      ...new Set(
        (Array.isArray(k.agesUsed) ? k.agesUsed : [])
          .filter((x: unknown): x is number => typeof x === 'number' && x >= 1)
          .map((x: number) => Math.floor(x)),
      ),
    ],
    secretRun: Math.max(0, Math.floor(num(k.secretRun, 0))),
    pile: {
      copper: Math.max(0, num(p.copper, 0)),
      silver: Math.max(0, num(p.silver, 0)),
      gold: Math.max(0, num(p.gold, 0)),
      platinum: Math.max(0, num(p.platinum, 0)),
      gems: normalizeCounts(p.gems),
    },
    gemsOwed: Math.max(0, num(k.gemsOwed, 0)),
  };
}

function normalizeKeepsakes(v: unknown): Legacy['keepsakes'] {
  const k = obj(v);
  const levels: Record<string, number> = {};
  for (const [id, n] of Object.entries(obj(k.levels)))
    if (keepsakeDef(id)) levels[id] = Math.max(0, Math.min(TUNING.keepsakes.maxLevel, Math.floor(num(n, 0))));
  const ok = (x: string) => !!keepsakeDef(x);
  return { packed: [...new Set(strs(k.packed, ok))], came: [...new Set(strs(k.came, ok))], levels, humAt: num(k.humAt, 0) };
}

function normalizeSnailLegacy(v: unknown): Legacy['snails'] {
  const k = obj(v);
  const S = TUNING.snails;
  const steps = Math.round(num(k.reserve, S.reserveStart) / S.reserveStep);
  return { jarRun: Math.max(0, Math.floor(num(k.jarRun, 0))), reserve: Math.min(S.reserveMax, steps * S.reserveStep) };
}

function normalizeSnailRun(v: unknown): GameState['snails'] {
  const k = obj(v);
  const rooms: Record<string, number> = {};
  for (const [id, n] of Object.entries(obj(k.rooms)))
    if (ROOMS.some((r) => r.id === id) && Math.floor(num(n, 0)) > 0) rooms[id] = Math.floor(num(n, 0));
  return {
    n: Math.floor(num(k.n, 0)),
    rooms,
    breedAt: num(k.breedAt, 0),
    shuffleAt: num(k.shuffleAt, 0),
    lineAt: num(k.lineAt, 0),
    heldAt: num(k.heldAt, 0),
    full: k.full === true,
  };
}

function normalizeKogoatRun(v: unknown): GameState['kogoat'] {
  const k = obj(v);
  const base = newKogoatRun();
  const at = Array.isArray(k.encounterAt) ? k.encounterAt : [];
  return {
    room: typeof k.room === 'string' && ROOMS.some((r) => r.id === k.room) ? k.room : base.room,
    moveAt: num(k.moveAt, 0),
    takeAt: num(k.takeAt, 0),
    lineAt: num(k.lineAt, 0),
    buriedUntil: num(k.buriedUntil, 0),
    encounterAt: base.encounterAt.map((_, i) => num(at[i], 0)),
    stare: num(k.stare, 0) >= 1 ? 1 : 0,
  };
}

/**
 * Rooms. The lair, den, lab, shaman circle and workshop are always there. Work rooms
 * are kept only if the save has them: a room swapped out stays gone. A save
 * with no rooms at all gets the starting set.
 */
function normalizeRooms(v: unknown, start: Record<string, RoomState>): Record<string, RoomState> {
  const saved = obj(v);
  const has = Object.keys(saved).some((k) => roomDef(k)?.slot);
  const rooms: Record<string, RoomState> = {};
  for (const def of ROOMS) {
    const r = saved[def.id];
    if (def.slot && has ? !r : !r && !start[def.id]) continue;
    const base = start[def.id] ?? { size: TUNING.roomStart };
    const o = obj(r);
    const room: RoomState = { size: num(o.size, base.size) };
    if (num(o.refit, 0) > 0) room.refit = num(o.refit, 0);
    if (num(o.deep, 0) >= 1) room.deep = Math.floor(num(o.deep, 0));
    const tr = obj(o.trade);
    if (oneOf(TRADE_GOODS, tr.from) && oneOf(TRADE_GOODS, tr.to) && tr.from !== tr.to) room.trade = { from: tr.from, to: tr.to };
    rooms[def.id] = room;
  }
  return rooms;
}

/**
 * The workshop. Saves from before it have the bench's one `mode` and its
 * progress (0 to 1) toward the next piece: that line gets the star and the work.
 */
function normalizeCraft(v: unknown, dragon: DragonState): CraftState {
  const c = obj(v);
  const out = newCraft();
  const bench = typeof c.mode === 'string';
  out.star = c.star === 'gear' || c.mode === 'gear' || c.mode === 'runed' ? 'gear' : 'kits';
  for (const id of ['kits', 'gear'] as const) {
    const l = obj(obj(c.lines)[id]);
    out.lines[id] = {
      on: l.on !== false,
      auto: l.auto !== false,
      keep: Math.min(TUNING.craft.keepMax, Math.floor(num(l.keep, 0))),
      work: Math.min(TUNING.craft.hours.adamantite, num(l.work, 0)),
    };
  }
  if (bench) out.lines[out.star].work = Math.min(1, num(c.progress, 0)) * TUNING.craft.hours[out.star === 'gear' ? 'iron' : 'kits'];
  out.reserve = snapReserve(num(c.reserve, out.reserve));
  // the bench never kept count of the biggest band: the last one is the best guess
  out.band = Math.floor(num(c.band, Math.max(dragon.lastRaid?.sent ?? 0, dragon.raid?.sent ?? 0)));
  for (const m of ALLOYS) out.dust[m] = Math.floor(num(obj(c.dust)[m], 0));
  const p = obj(c.pile);
  if (oneOf(ALLOYS, p.metal) && oneOf(PILE_STAGES, p.stage))
    out.pile = {
      metal: p.metal,
      sets: Math.floor(num(p.sets, 0)),
      stage: p.stage,
      fire: Math.min(TUNING.alloys.fireHours, num(p.fire, 0)),
    };
  const a = obj(c.art);
  out.art.on = a.on !== false;
  out.art.work = Math.min(Math.max(...Object.values(TUNING.craft.art.hours)), num(a.work, 0));
  out.art.turn = Math.floor(num(a.turn, 0)) % ART_KINDS.length;
  for (const id of ART_IDS) out.art.made[id] = Math.floor(num(obj(a.made)[id], 0));
  return out;
}

const PILE_STAGES = ['stack', 'fire', 'beat'] as const;

/** Gear by grade. Older saves kept iron and runed sets as two numbers: runed ones are adamantite now, as strong as they were. */
function normalizeGear(v: unknown, runed: unknown): Gear {
  const out = noGear();
  if (typeof v === 'object') for (const g of GRADES) out[g] = Math.floor(num(obj(v)[g], 0));
  else out.iron = Math.floor(num(v, 0));
  out.adamantite += Math.floor(num(runed, 0));
  return out;
}

/** What the band out raiding wears. Older saves kept how many had gear, and how many of those were runed. */
function raidGear(raid: Record<string, unknown>): Gear {
  if (raid.gear) return normalizeGear(raid.gear, 0);
  const all = Math.floor(num(raid.geared, 0));
  const runed = Math.min(all, Math.floor(num(raid.runed, 0)));
  return normalizeGear(all - runed, runed);
}

function normalizeLastRaid(v: unknown): LastRaid | null {
  const x = obj(v);
  if (typeof x.target !== 'string') return null;
  return {
    target: x.target,
    at: num(x.at, 0),
    won: x.won === true,
    loot: typeof x.loot === 'string' ? x.loot : '',
    hurt: x.hurt === true,
    sent: Math.floor(num(x.sent, 0)),
    lost: Math.floor(num(x.lost, 0)),
    ...(typeof x.place === 'string' ? { place: x.place } : {}),
    ...(num(x.damaged, 0) >= 1 ? { damaged: Math.floor(num(x.damaged, 0)) } : {}),
  };
}

function normalizeRaid(v: unknown, now: number): RaidState | null {
  const x = obj(v);
  if (typeof x.target !== 'string') return null;
  return {
    target: x.target,
    until: num(x.until, now),
    sent: Math.floor(num(x.sent, 0)),
    geared: countGear(raidGear(x)),
    gear: raidGear(x),
    trained: Math.floor(num(x.trained, 0)),
    chance: Math.min(1, num(x.chance, 0.5)),
    lossShare: Math.min(1, num(x.lossShare, 0)),
    ...(typeof x.lossK === 'number' && Number.isFinite(x.lossK) ? { lossK: x.lossK } : {}),
    odds: num(x.odds, 1),
  };
}

function normalizeMending(v: unknown): GameState['mending'] {
  const m = obj(v);
  return {
    sets: m.sets ? normalizeGear(m.sets, 0) : normalizeGear(m.gear, m.runed),
    work: Math.min(TUNING.craft.mend * TUNING.craft.hours.adamantite, num(m.work, 0)),
  };
}

/** A save from before the workshop: a couple of idle kobolds join the elder, so gear is made about as fast as at the bench. */
function staffWorkshop(state: GameState) {
  if (!roomOpen(state, 'crafter')) return;
  const n = Math.min(TUNING.craft.oldSaveMakers, state.idle);
  state.idle -= n;
  state.crews.crafter = (state.crews.crafter ?? 0) + n;
}

export function normalize(raw: unknown, now: number): GameState {
  const s = obj(raw);
  const base = newGame(now);
  const res = emptyRes();
  const r = obj(s.res);
  for (const def of RESOURCES) res[def.id] = num(r[def.id], s.res ? 0 : base.res[def.id]);
  const rooms = normalizeRooms(s.rooms, base.rooms);
  // a refit started under a longer fit-out time finishes no later than a new one would
  const refitBy = num(s.lastTick, now) + TUNING.slots.refitHours * 3_600_000;
  for (const room of Object.values(rooms)) if (room.refit && room.refit > refitBy) room.refit = refitBy;
  const d = obj(s.dragon);
  const dragon: DragonState = {
    hatched: d.hatched === true,
    hatchedAt: num(d.hatchedAt, 0),
    size: num(d.size, 0),
    why: oneOf(WHY, d.why) ? d.why : null,
    raid: null,
    restUntil: num(d.restUntil, 0),
    cooldowns: normalizeCounts(d.cooldowns),
    raided: normalizeCounts(d.raided),
    wins: normalizeCounts(d.wins),
    lastRaid: null,
    seasoning: oneOf(SEASONINGS, d.seasoning) ? d.seasoning : 'none',
    garnish: d.garnish === true,
    eaten: Object.fromEntries(Object.entries(normalizeCounts(d.eaten)).filter(([k]) => GEMS.some((g) => g.id === k))),
    garnishDue: Math.max(0, Math.min(1, num(d.garnishDue, 0))),
    form: oneOf(METALS, d.form) ? d.form : null,
    jewelled: d.jewelled === true,
    trueForm: oneOf(TRUE_FORM_IDS, d.trueForm) ? d.trueForm : null,
    kind: kindDef(str(d.kind))?.id ?? null,
    seasoned: Object.fromEntries(Object.entries(normalizeAmounts(d.seasoned)).filter(([k]) => (SEASONINGS as string[]).includes(k))),
  };
  dragon.lastRaid = normalizeLastRaid(d.lastRaid);
  dragon.raid = normalizeRaid(d.raid, now);
  // before 2 Jan 2027 the dragon raided guarded places: one under way is the kobolds' own now
  const ex = obj(s.explore);
  let terrorRaid = normalizeRaid(ex.raid, now);
  let terrorLast = normalizeLastRaid(ex.lastRaid);
  if (dragon.raid?.target.startsWith('guarded:')) {
    terrorRaid ??= dragon.raid;
    dragon.raid = null;
  }
  if (dragon.lastRaid?.place) {
    terrorLast ??= dragon.lastRaid;
    dragon.lastRaid = null;
  }
  const rs = obj(s.research);
  const cur = obj(rs.current);
  const research: GameState['research'] = {
    done: strs(rs.done, (x) => RESEARCH.some((p) => p.id === x)),
    current:
      typeof cur.id === 'string' && RESEARCH.some((p) => p.id === cur.id)
        ? { id: cur.id, need: num(cur.need, 1), have: num(cur.have, 0) }
        : null,
    banked: num(rs.banked, 0),
  };
  const usedIds = new Set<number>();
  const discoveries = objs(s.discoveries)
    .filter((x) => typeof x.kind === 'string' && DISCOVERY_KINDS.some((k) => k.id === x.kind))
    .map((x, i) => {
      const kind = str(x.kind);
      // ids kept unique, like named kobolds and colonies, so sending kobolds goes to the right place
      let id = Math.floor(num(x.id, i + 1));
      while (usedIds.has(id)) id++;
      usedIds.add(id);
      return {
        id,
        kind,
        name: typeof x.name === 'string' ? x.name : kind,
        left: num(x.left, 0),
        total: num(x.total, num(x.left, 0)),
        danger: num(x.danger, 0.005),
        n: Math.floor(num(x.n, 0)),
        foundAt: num(x.foundAt, now),
        deathAcc: num(x.deathAcc, 0),
        ...(num(x.rich, 1) > 1 ? { rich: num(x.rich, 1) } : {}),
      };
    });
  // the ids are the raid list's, so they have to be unique too
  const guarded: Guarded[] = objs(obj(s.explore).guarded)
    .filter((x) => oneOf(GUARDED_KINDS, x.kind) && num(x.terror, 0) >= 1)
    .map((x) => {
      let id = Math.floor(num(x.id, 1));
      while (usedIds.has(id)) id++;
      usedIds.add(id);
      return {
        id,
        kind: x.kind as GuardedKind,
        terror: Math.floor(num(x.terror, 1)),
        ...(DISCOVERY_KINDS.some((k) => k.id === x.seam && !k.cache) ? { seam: str(x.seam) } : {}),
      };
    });
  const fears: GameState['fears'] = {};
  for (const [k, v] of Object.entries(obj(s.fears))) {
    const c = Math.floor(num(obj(v).count, 0));
    if (c > 0) fears[k] = { count: c, firstAt: num(obj(v).firstAt, now), where: str(obj(v).where) };
  }
  const odd: GameState['oddities'] = {};
  for (const [k, v] of Object.entries(obj(s.oddities))) {
    const c = Math.floor(num(obj(v).count, 0));
    if (c > 0) odd[k] = { count: c, firstAt: num(obj(v).firstAt, 0) };
  }
  const named = normalizeNamed(s.named);
  const legacy = normalizeLegacy(s.legacy);
  // saves from before the Kogoat came along: one already on the shelf counts as found this run
  if (odd.kogoat && !legacy.kogoat.foundRun) legacy.kogoat.foundRun = legacy.run;
  const settings = obj(s.settings);
  // kobolds in a kind of room the game no longer has (the gem cutters' bench) go idle
  const crews = normalizeCounts(s.crews, true);
  let idle = Math.floor(num(s.idle, 0));
  for (const [id, n] of Object.entries(crews))
    if (!roomDef(id.startsWith('dig:') ? id.slice(4) : id)) {
      idle += n;
      delete crews[id];
    }
  // and any over a room's crew cap (the nursery's 20 nurses, the kitchen's 15 cooks...)
  for (const [id, b] of Object.entries(CREW_CAPS)) {
    const most = Math.round(b.cap / b.per);
    const n = crews[id] ?? 0;
    if (n > most) {
      idle += n - most;
      crews[id] = most;
    }
  }
  const newcomer =
    typeof s.newcomer === 'string' && (s.newcomer === 'auto' || s.newcomer === 'idle' || roomDef(s.newcomer)) ? s.newcomer : 'auto';
  const out: GameState = {
    res,
    gems: normalizeCounts(s.gems),
    totalEarned: num(s.totalEarned, 0),
    idle,
    crews,
    newcomer,
    rooms,
    discoveries,
    nextDiscoveryId: Math.max(
      Math.floor(num(s.nextDiscoveryId, 1)),
      ...[...discoveries, ...guarded].map((x: { id: number }) => x.id + 1),
      1,
    ),
    explore: {
      points: num(obj(s.explore).points, 0),
      found: Math.floor(num(obj(s.explore).found, 0)),
      brought: normalizeAmounts(obj(s.explore).brought),
      guarded,
      secrets: normalizeSecrets(obj(s.explore).secrets),
      raid: terrorRaid,
      lastRaid: terrorLast,
    },
    artifacts: objs(s.artifacts)
      .filter((x) => typeof x.name === 'string' && num(x.worth, 0) > 0)
      .map((x) => ({ name: str(x.name), worth: num(x.worth, 0), foundAt: num(x.foundAt, now) })),
    named,
    nextNamedId: Math.max(Math.floor(num(s.nextNamedId, 1)), ...named.map((k) => k.id + 1), 1),
    craft: normalizeCraft(s.craft, dragon),
    kits: Math.floor(num(s.kits, 0)),
    eggs: Math.max(0, Math.floor(num(s.eggs, 0))),
    oil: Math.max(0, num(s.oil, 0)),
    gear: normalizeGear(s.gear, s.runed),
    mending: normalizeMending(s.mending),
    deepRaid: { at: num(obj(s.deepRaid).at, 0), warned: obj(s.deepRaid).warned === true },
    trained: Math.max(0, num(s.trained, 0)),
    // saves from before the clutch: a warren with a nursery already, or big enough, has had one
    clutch:
      s.clutch === true ||
      !!obj(s.rooms).nursery ||
      num(s.idle, 0) + Object.values(obj(s.crews)).reduce((a: number, b) => a + num(b, 0), 0) >= TUNING.newRooms.clutchAt,
    dragon,
    research,
    chief: normalizeChief(s.chief),
    chronicle: objs(s.chronicle)
      .filter((e) => typeof e.text === 'string')
      .map((e) => ({ t: num(e.t, 0), text: str(e.text) }))
      .slice(-CHRONICLE_MAX),
    oddities: odd,
    colonies: normalizeColonies(s.colonies),
    fears,
    losses: { died: Math.floor(num(obj(s.losses).died, 0)), mishapAcc: Math.min(1, num(obj(s.losses).mishapAcc, 0)) },
    candidates: Object.fromEntries(
      Object.entries(obj(s.candidates)).map(([seat, list]) => [
        seat,
        (Array.isArray(list) ? list : [])
          .filter((c) => typeof obj(c).name === 'string' && typeof obj(c).perk === 'string')
          .slice(0, TUNING.candidatesMax)
          .map((c) => ({ name: obj(c).name as string, perk: obj(c).perk as string, look: Math.floor(num(obj(c).look, 0)) % 6 })),
      ]),
    ),
    stories: Object.fromEntries(Object.entries(obj(s.stories)).map(([k, v]) => [k, Math.min(1, Math.max(0, num(v, 0)))])),
    arrivalProgress: num(s.arrivalProgress, 0),
    lastTick: num(s.lastTick, now),
    createdAt: num(s.createdAt, now),
    settings: {
      motion: settings.motion === 'low' ? 'low' : 'normal',
      goal: settings.goal !== false,
      skew: Math.max(0, num(settings.skew, 0)),
      debug: settings.debug === true,
      debugTime: {
        sped: Math.max(0, num(obj(settings.debugTime).sped, 0)),
        skipped: Math.max(0, num(obj(settings.debugTime).skipped, 0)),
        since: num(obj(settings.debugTime).since, num(s.createdAt, now)),
      },
    },
    seed: typeof s.seed === 'number' && Number.isInteger(s.seed) && s.seed !== 0 ? s.seed : base.seed,
    legacy,
    kogoat: normalizeKogoatRun(s.kogoat),
    moot: normalizeMoot(s.moot),
    snails: normalizeSnailRun(s.snails),
    evolved: objs(s.evolved)
      .filter((e) => typeof e.title === 'string' && Array.isArray(e.gains))
      .slice(-5)
      .map((e) => ({ title: str(e.title), gains: strs(e.gains) })),
    told: [...new Set(strs(s.told, (x) => !!roomDef(x)))],
    lastHappening: typeof s.lastHappening === 'string' ? s.lastHappening : '',
  };
  loadSubrooms(out);
  if (!obj(s.rooms).crafter) staffWorkshop(out);
  // saves from before `told`: a room that already has workers has had its first line
  if (!Array.isArray(s.told)) out.told = ROOMS.filter((def) => inRoom(out, def.id) > 0).map((def) => def.id);
  return out;
}

export function serialize(state: GameState, now: number): string {
  const file: SaveFile = { version: SAVE_VERSION, savedAt: now, state };
  return JSON.stringify(file);
}

export function deserialize(text: string, now: number): GameState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new SaveError('The save is not valid JSON');
  }
  if (!isObj(parsed) || !('state' in parsed)) throw new SaveError('The save has no game in it');
  const file = parsed;
  const version = typeof file.version === 'number' ? file.version : 1;
  return normalize(migrate(file.state, version), now);
}

export type LoadResult =
  | { kind: 'new'; state: GameState }
  | { kind: 'loaded'; state: GameState; savedAt: number | null; migratedFrom?: number }
  /** The stored save couldn't be read (or is from a newer version). It is still in the store, untouched. */
  | { kind: 'error'; state: GameState; error: string; newer: boolean; text: string };

/** When a stored save was written, read from its first few characters without parsing it all. Null if it doesn't say. */
export function savedAtOf(text: string | null): number | null {
  const m = text ? /^\{"version":\d+,"savedAt":(\d+)/.exec(text) : null;
  return m ? Number(m[1]) : null;
}

export function load(store: KeyValueStore, now: number): LoadResult {
  const text = store.get(SAVE_KEY);
  if (!text) return { kind: 'new', state: newGame(now) };
  let version: unknown;
  try {
    version = (JSON.parse(text) as { version?: unknown } | null)?.version;
  } catch {
    // not JSON at all: deserialize below says so
  }
  try {
    const state = deserialize(text, now);
    if (version !== SAVE_VERSION) {
      store.set(BACKUP_KEY, text);
      return { kind: 'loaded', state, savedAt: savedAtOf(text), ...(typeof version === 'number' ? { migratedFrom: version } : {}) };
    }
    return { kind: 'loaded', state, savedAt: savedAtOf(text) };
  } catch (e) {
    store.set(UNREADABLE_KEY, text);
    const newer = typeof version === 'number' && version > SAVE_VERSION;
    return { kind: 'error', state: newGame(now), error: (e as Error).message, newer, text };
  }
}

/** Save the game. False if the store couldn't keep it. */
export function write(store: KeyValueStore, state: GameState, now: number): boolean {
  return store.set(SAVE_KEY, serialize(state, now));
}

export function exportSave(state: GameState, now: number): string {
  const bytes = new TextEncoder().encode(serialize(state, now));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

export function importSave(text: string, now: number): GameState {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return deserialize(trimmed, now);
  let json: string;
  try {
    const bin = atob(trimmed);
    json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    throw new SaveError('That does not look like an exported save');
  }
  return deserialize(json, now);
}

function traitLevels(x: unknown): Partial<Record<TraitId, number>> {
  const o = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
  const out: Partial<Record<TraitId, number>> = {};
  for (const id of ['scales', 'eyes', 'claws', 'backs'] as const) {
    const n = Math.max(0, Math.floor(num(o[id], 0)));
    if (n) out[id] = n;
  }
  return out;
}

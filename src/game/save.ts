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
import { chiefPerkDef, perkDef } from './perks';
import { type Focus, FOCUSES, SITE_KINDS } from './colony-sites';
import { DISCOVERY_KINDS, GEMS, METALS, RESOURCES, ROOMS, roomDef } from './data';
import { CREW_CAPS, inRoom, TRADE_GOODS } from './rooms';
import { loadSubrooms } from './room-actions';
import { isAdaptation, maxAdaptRank, SITES, TRUE_FORMS, type AdaptationId } from './sites';
import { isGift, maxGiftRank } from './forms';
import { keepsakeDef } from './keepsakes';
import { lorePage } from './lore';
import { RESEARCH } from './research';
import { CHALLENGES, HEIRLOOMS, MILESTONES } from './heirlooms';
import { TUNING } from './tuning';
import {
  CHRONICLE_MAX,
  emptyRes,
  newGame,
  newKogoatRun,
  newLegacy,
  type DragonState,
  type GameState,
  type Legacy,
  type NamedKobold,
  type ColonySite,
  type Seasoning,
  type LineEntry,
  type LoreFind,
  type RoomState,
  type WorkProgress,
} from './state';
import { workDef } from './works';

/** MIGRATIONS[v] upgrades a state at version v to version v + 1. */
export type Migration = (state: any) => any;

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
const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});

/**
 * Version 4 rebuilt the game around rooms that fill up while you're away,
 * food, discoveries, a tech tree and a dragon that grows without stages.
 * Older games start over (only the settings are kept); the old save is kept
 * as a backup.
 */
const startOver: Migration = (s) => ({ settings: s?.settings });

/**
 * Version 5: work rooms start at 30 paces (room for 3) instead of 20. Any
 * work room still smaller than that is raised to it, so a run in progress
 * gets the bigger start too.
 */
const biggerStartRooms: Migration = (s) => {
  const rooms = s?.rooms;
  if (!rooms || typeof rooms !== 'object') return s;
  for (const [id, r] of Object.entries(rooms as Record<string, any>)) {
    if (id === 'den' || id === 'lair' || !r || typeof r !== 'object') continue;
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

function normalizeChief(c: any, now: number): Chief | null {
  if (!c || typeof c !== 'object' || typeof c.name !== 'string' || !c.name.trim()) return null;
  const known = (xs: unknown) => (Array.isArray(xs) ? xs.filter((x): x is string => typeof x === 'string' && !!chiefPerkDef(x)) : []);
  const perks = [...new Set(known(c.perks))];
  // a Chief from before perks starts the perk clock now
  return { name: c.name.trim().slice(0, 24), since: num(c.since, now), perks, offer: known(c.offer).filter((p) => !perks.includes(p)) };
}

/** Amounts that can be fractional (resources), dropping anything not a positive number. */
function normalizeAmounts(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(obj(v))) if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[k] = n;
  return out;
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
  const sites = (Array.isArray(c.sites) ? c.sites : [])
    .filter((x: any) => x && typeof x.kind === 'string' && SITE_KINDS.some((k) => k.id === x.kind))
    .map((x: any, i: number): ColonySite => {
      let id = Math.floor(num(x.id, i + 1));
      while (used.has(id)) id++;
      used.add(id);
      const col = x.colony && typeof x.colony === 'object' ? x.colony : null;
      return {
        id,
        kind: x.kind,
        foundAt: num(x.foundAt, 0),
        colony: col
          ? {
              ...colonyFocus(x.kind, col.focus, col.second),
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
function normalizeStoried(e: any): Pick<LineEntry, 'storied' | 'stories'> {
  const out: Pick<LineEntry, 'storied' | 'stories'> = {};
  const k = e.storied;
  if (k && typeof k.name === 'string')
    out.storied = {
      name: k.name.slice(0, 24),
      title: typeof k.title === 'string' ? k.title.slice(0, 40) : '',
      look: Math.floor(num(k.look, 0)) % 6,
      room: typeof k.room === 'string' ? k.room : '',
      line: typeof k.line === 'string' ? k.line.slice(0, 24) : k.name.slice(0, 24),
      depth: Math.max(0, Math.floor(num(k.depth, 0))),
    };
  if (Array.isArray(e.stories))
    out.stories = e.stories
      .filter((x: any) => x && typeof x.name === 'string')
      .map((x: any) => ({ name: x.name.slice(0, 60), lines: strs(x.lines).slice(-TUNING.legacy.archiveStories) }));
  return out;
}

function normalizeNamed(v: unknown): NamedKobold[] {
  if (!Array.isArray(v)) return [];
  const used = new Set<number>();
  return v
    .filter((k) => k && typeof k.name === 'string')
    .map((k: any, i: number): NamedKobold => {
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
        traits: Array.isArray(k.traits) ? k.traits.filter((x: unknown) => typeof x === 'string') : [],
        perks: Array.isArray(k.perks) ? k.perks.filter((x: unknown) => typeof x === 'string' && perkDef(x)) : [],
        offer: Array.isArray(k.offer) ? k.offer.filter((x: unknown) => typeof x === 'string' && perkDef(x)) : [],
        ...(k.kin && typeof k.kin.line === 'string'
          ? { kin: { line: k.kin.line.slice(0, 24), depth: Math.max(0, Math.floor(num(k.kin.depth, 0))) } }
          : {}),
        history: Array.isArray(k.history)
          ? k.history
              .filter((h: any) => h && typeof h.text === 'string')
              .map((h: any) => ({ t: num(h.t, 0), text: h.text }))
              .slice(-30)
          : [],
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
  const line: LineEntry[] = (Array.isArray(l.line) ? l.line : [])
    .filter((e: any) => e && typeof e === 'object')
    .map((e: any) => ({
      run: Math.floor(num(e.run, 1)),
      chief: typeof e.chief === 'string' ? e.chief.slice(0, 24) : 'The Chief',
      size: num(e.size, 0),
      days: num(e.days, 0),
      milestones: strs(e.milestones, known),
      points: num(e.points, 0),
      ...(typeof e.form === 'string' ? { form: e.form.slice(0, 40) } : {}),
      ...(Array.isArray(e.gifts) ? { gifts: strs(e.gifts) } : {}),
      ...(e.blood && typeof e.blood === 'object' ? { blood: gifts(e.blood) } : {}),
      ...(e.pass && typeof e.pass === 'object' ? { pass: gifts(e.pass) } : {}),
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
      ...(e.work && typeof e.work.id === 'string' && workDef(e.work.id)
        ? { work: { id: e.work.id, n: Math.max(0, Math.floor(num(e.work.n, 0))) } }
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
    tomb: num(l.tomb, 0),
    stair: Math.floor(num(l.stair, 0)),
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
    site: SITES.some((x) => x.id === l.site) ? l.site : 'old-cave',
    nextSite: SITES.some((x) => x.id === l.nextSite) ? l.nextSite : 'old-cave',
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

/** Grand works: only works that exist, with whole shares. */
function normalizeWorks(v: unknown): Record<string, WorkProgress> {
  const out: Record<string, WorkProgress> = {};
  for (const [id, r] of Object.entries(obj(v))) {
    if (!workDef(id)) continue;
    const w = obj(r);
    const shares = (Array.isArray(w.shares) ? w.shares : [])
      .filter((x: any) => x && typeof x === 'object')
      .map((x: any) => ({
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
function normalizeHeirTiers(l: Record<string, any>, known: (x: string) => boolean): Record<string, number> {
  const out: Record<string, number> = {};
  if (l.heirTiers && typeof l.heirTiers === 'object') {
    for (const h of HEIRLOOMS) {
      const n = Math.max(0, Math.min(4, Math.floor(num(l.heirTiers[h.id], 0))));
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
 * Rooms. The lair, den, lab and shaman circle are always there. Work rooms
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
    if (TRADE_GOODS.includes(tr.from) && TRADE_GOODS.includes(tr.to) && tr.from !== tr.to) room.trade = { from: tr.from, to: tr.to };
    rooms[def.id] = room;
  }
  return rooms;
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
    why: (WHY as readonly string[]).includes(d.why) ? d.why : null,
    raid: null,
    restUntil: num(d.restUntil, 0),
    cooldowns: normalizeCounts(d.cooldowns),
    raided: normalizeCounts(d.raided),
    wins: normalizeCounts(d.wins),
    lastRaid: null,
    seasoning: (SEASONINGS as string[]).includes(d.seasoning) ? d.seasoning : 'none',
    garnish: d.garnish === true,
    eaten: Object.fromEntries(Object.entries(normalizeCounts(d.eaten)).filter(([k]) => GEMS.some((g) => g.id === k))),
    garnishDue: Math.max(0, Math.min(1, num(d.garnishDue, 0))),
    form: (METALS as unknown[]).includes(d.form) ? d.form : null,
    jewelled: d.jewelled === true,
    trueForm: TRUE_FORMS.some((f) => f.id === d.trueForm) ? d.trueForm : null,
    seasoned: Object.fromEntries(Object.entries(normalizeAmounts(d.seasoned)).filter(([k]) => (SEASONINGS as string[]).includes(k))),
  };
  const lr = obj(d.lastRaid);
  if (typeof lr.target === 'string')
    dragon.lastRaid = {
      target: lr.target,
      at: num(lr.at, 0),
      won: lr.won === true,
      loot: typeof lr.loot === 'string' ? lr.loot : '',
      hurt: lr.hurt === true,
      sent: Math.floor(num(lr.sent, 0)),
      lost: Math.floor(num(lr.lost, 0)),
    };
  const raid = obj(d.raid);
  if (typeof raid.target === 'string')
    dragon.raid = {
      target: raid.target,
      until: num(raid.until, now),
      sent: Math.floor(num(raid.sent, 0)),
      geared: Math.floor(num(raid.geared, 0)),
      runed: Math.floor(num(raid.runed, 0)),
      trained: Math.floor(num(raid.trained, 0)),
      chance: Math.min(1, num(raid.chance, 0.5)),
      lossShare: Math.min(1, num(raid.lossShare, 0)),
      ...(typeof raid.lossK === 'number' && Number.isFinite(raid.lossK) ? { lossK: raid.lossK } : {}),
      odds: num(raid.odds, 1),
    };
  const rs = obj(s.research);
  const cur = obj(rs.current);
  const research: GameState['research'] = {
    done: Array.isArray(rs.done) ? rs.done.filter((x: unknown) => typeof x === 'string' && RESEARCH.some((p) => p.id === x)) : [],
    current:
      typeof cur.id === 'string' && RESEARCH.some((p) => p.id === cur.id)
        ? { id: cur.id, need: num(cur.need, 1), have: num(cur.have, 0) }
        : null,
    banked: num(rs.banked, 0),
  };
  const usedIds = new Set<number>();
  const discoveries = (Array.isArray(s.discoveries) ? s.discoveries : [])
    .filter((x: any) => x && typeof x.kind === 'string' && DISCOVERY_KINDS.some((k) => k.id === x.kind))
    .map((x: any, i: number) => {
      // ids kept unique, like named kobolds and colonies, so sending kobolds goes to the right place
      let id = Math.floor(num(x.id, i + 1));
      while (usedIds.has(id)) id++;
      usedIds.add(id);
      return {
        id,
        kind: x.kind,
        name: typeof x.name === 'string' ? x.name : x.kind,
        left: num(x.left, 0),
        total: num(x.total, num(x.left, 0)),
        danger: num(x.danger, 0.005),
        n: Math.floor(num(x.n, 0)),
        foundAt: num(x.foundAt, now),
        deathAcc: num(x.deathAcc, 0),
        ...(num(x.rich, 1) > 1 ? { rich: num(x.rich, 1) } : {}),
      };
    });
  const fears: GameState['fears'] = {};
  for (const [k, v] of Object.entries(obj(s.fears))) {
    const c = Math.floor(num(obj(v).count, 0));
    if (c > 0) fears[k] = { count: c, firstAt: num(obj(v).firstAt, now), where: typeof obj(v).where === 'string' ? obj(v).where : '' };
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
  const craft = obj(s.craft);
  // kobolds in a kind of room the game no longer has (the gem cutters' bench) go idle
  const crews = normalizeCounts(s.crews, true);
  let idle = Math.floor(num(s.idle, 0));
  for (const id of Object.keys(crews))
    if (!roomDef(id.startsWith('dig:') ? id.slice(4) : id)) {
      idle += crews[id];
      delete crews[id];
    }
  // and any over a room's crew cap (the nursery's 20 nurses, the kitchen's 15 cooks...)
  for (const [id, b] of Object.entries(CREW_CAPS)) {
    const most = Math.round(b.cap / b.per);
    if ((crews[id] ?? 0) > most) {
      idle += crews[id] - most;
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
    nextDiscoveryId: Math.max(Math.floor(num(s.nextDiscoveryId, 1)), ...discoveries.map((x: { id: number }) => x.id + 1), 1),
    explore: {
      points: num(obj(s.explore).points, 0),
      found: Math.floor(num(obj(s.explore).found, 0)),
      brought: normalizeAmounts(obj(s.explore).brought),
    },
    named,
    nextNamedId: Math.max(Math.floor(num(s.nextNamedId, 1)), ...named.map((k) => k.id + 1), 1),
    craft: { mode: craft.mode === 'gear' || craft.mode === 'runed' ? craft.mode : 'kits', progress: Math.min(1, num(craft.progress, 0)) },
    kits: Math.floor(num(s.kits, 0)),
    oil: Math.max(0, num(s.oil, 0)),
    gear: Math.floor(num(s.gear, 0)),
    runed: Math.floor(num(s.runed, 0)),
    deepRaid: { at: num(obj(s.deepRaid).at, 0), warned: obj(s.deepRaid).warned === true },
    trained: Math.max(0, num(s.trained, 0)),
    dragon,
    research,
    chief: normalizeChief(s.chief, num(s.lastTick, now)),
    chronicle: (Array.isArray(s.chronicle) ? s.chronicle : [])
      .filter((e: any) => e && typeof e.text === 'string')
      .map((e: any) => ({ t: num(e.t, 0), text: String(e.text) }))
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
      debugTime: {
        sped: Math.max(0, num(obj(settings.debugTime).sped, 0)),
        skipped: Math.max(0, num(obj(settings.debugTime).skipped, 0)),
        since: num(obj(settings.debugTime).since, num(s.createdAt, now)),
      },
    },
    seed: typeof s.seed === 'number' && Number.isInteger(s.seed) && s.seed !== 0 ? s.seed : base.seed,
    legacy,
    kogoat: normalizeKogoatRun(s.kogoat),
    snails: normalizeSnailRun(s.snails),
    evolved: (Array.isArray(s.evolved) ? s.evolved : [])
      .filter((e: any) => e && typeof e.title === 'string' && Array.isArray(e.gains))
      .slice(-5)
      .map((e: any) => ({ title: String(e.title), gains: e.gains.filter((g: unknown) => typeof g === 'string').map(String) })),
    told: [...new Set(strs(s.told, (x) => !!roomDef(x)))],
    lastHappening: typeof s.lastHappening === 'string' ? s.lastHappening : '',
  };
  loadSubrooms(out);
  // saves from before `told`: a room that already has workers has had its first line
  if (!Array.isArray(s.told)) out.told = ROOMS.filter((def) => inRoom(out, def.id) > 0).map((def) => def.id);
  return out;
}

export function serialize(state: GameState, now: number): string {
  const file: SaveFile = { version: SAVE_VERSION, savedAt: now, state };
  return JSON.stringify(file);
}

export function deserialize(text: string, now: number): GameState {
  let file: any;
  try {
    file = JSON.parse(text);
  } catch {
    throw new SaveError('The save is not valid JSON');
  }
  if (!file || typeof file !== 'object' || !('state' in file)) throw new SaveError('The save has no game in it');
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

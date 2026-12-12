// Colonies. Once Wayfinding is researched, explorers now and then turn up a
// site where a daughter warren could live. Each site opens a warden's seat.
// With a named kobold in the seat, the colony can be founded if the warren
// can spare the kobolds, wood, stone and greens. A colony looks after
// itself: it grows toward what its site can hold at the site's own pace,
// works on one focus the player picks, and sends what it makes home. The site shapes the colony.

import { RESOURCES, type ResourceId } from './data';
import { elderBonus, elderOf, fullName } from './named';
import { mult, unlocked } from './research';
import type { GameState } from './state';
import { TUNING } from './tuning';
import { adaptBonus, hasTrueForm, siteIs } from './sites';

/** What a colony can work: one resource per focus. It picks a primary and a different secondary. */
export type Focus = 'greens' | 'meat' | 'wood' | 'stone' | 'copper' | 'kobolds' | 'research';

export const FOCUSES: { id: Focus; name: string; text: string }[] = [
  { id: 'greens', name: 'Greens', text: 'grows greens and sends them home' },
  { id: 'meat', name: 'Meat', text: 'raises grubs and catches fish, and sends the meat home for the dragon' },
  { id: 'wood', name: 'Mushroom wood', text: 'cuts mushroom wood and sends it home' },
  { id: 'stone', name: 'Stone', text: 'cuts stone and sends it home' },
  { id: 'copper', name: 'Copper', text: 'digs copper (and iron, where there is some) for the hoard' },
  { id: 'kobolds', name: 'Kobolds sent home', text: 'raises hatchlings and sends them home to the warren, while a bed is free' },
  {
    id: 'research',
    name: 'Research',
    text: "Out here, with nobody to stop them, the kobolds poke at things they shouldn't and lick whatever they find. Whoever is still standing writes down what happened.",
  },
];

export function focusName(id: Focus): string {
  return FOCUSES.find((f) => f.id === id)?.name ?? id;
}

export interface SiteKind {
  id: string;
  name: string;
  text: string;
  /** How well each focus works here (×), matching what the text says. */
  focus: Record<Focus, number>;
  /** How many kobolds the colony can grow to (× the base). */
  room: number;
  /** How fast the colony grows (× the base). */
  grow: number;
  /** Iron alongside copper when copper is worked. */
  iron?: boolean;
}

export const SITE_KINDS: SiteKind[] = [
  {
    id: 'flooded-cavern',
    name: 'Flooded cavern',
    text: 'Still water and soft moss everywhere. Food grows fast here, and there are fish, but there is little good stone.',
    focus: { greens: 1.6, meat: 1.3, wood: 0.8, stone: 0.5, copper: 0.8, kobolds: 1, research: 1 },
    room: 1,
    grow: 1,
  },
  {
    id: 'dwarf-hall',
    name: 'Old dwarf hall',
    text: 'Carved halls the dwarves left behind. Fine stone, old iron still in the walls, and carvings nobody can read yet.',
    focus: { greens: 0.7, meat: 0.7, wood: 0.6, stone: 1.7, copper: 1.1, kobolds: 1, research: 1.3 },
    room: 1,
    grow: 1,
    iron: true,
  },
  {
    id: 'crystal-grotto',
    name: 'Crystal grotto',
    text: 'Glittering walls and narrow ledges. Rich in metal, but cramped. The glitter draws the curious in.',
    focus: { greens: 0.6, meat: 0.6, wood: 0.6, stone: 1, copper: 1.8, kobolds: 0.8, research: 1.3 },
    room: 0.7,
    grow: 0.8,
  },
  {
    id: 'fungal-forest',
    name: 'Fungal forest',
    text: 'Mushrooms the size of towers. Plenty of wood and food, and room to spread out.',
    focus: { greens: 1.3, meat: 0.8, wood: 1.6, stone: 0.6, copper: 0.6, kobolds: 1, research: 1 },
    room: 1.3,
    grow: 1,
  },
  {
    id: 'warm-vents',
    name: 'Warm vents',
    text: 'Warm air rises from below. Kobolds love it here, and the colony grows fast and big. Almost too comfortable to get anything done.',
    focus: { greens: 1, meat: 1, wood: 0.9, stone: 0.9, copper: 0.9, kobolds: 2, research: 0.8 },
    room: 1.5,
    grow: 1.8,
  },
];

/** A site's resources, best first (ties in the order FOCUSES lists them). */
export function bestFocuses(kind: SiteKind): Focus[] {
  return FOCUSES.map((f) => f.id).sort((a, b) => kind.focus[b] - kind.focus[a]);
}

export function siteKind(id: string): SiteKind {
  return SITE_KINDS.find((k) => k.id === id) ?? SITE_KINDS[0];
}

export const SEAT_PREFIX = 'site:';

export function siteSeat(siteId: number): string {
  return `${SEAT_PREFIX}${siteId}`;
}

export function isSiteSeat(seat: string): boolean {
  return seat.startsWith(SEAT_PREFIX);
}

export function siteOf(state: GameState, seat: string) {
  if (!isSiteSeat(seat)) return undefined;
  const id = Number(seat.slice(SEAT_PREFIX.length));
  return state.colonies.sites.find((x) => x.id === id);
}

export function siteName(state: GameState, seat: string): string {
  const s = siteOf(state, seat);
  return s ? `the ${siteKind(s.kind).name.toLowerCase()}` : 'a lost site';
}

export function wardenTitle(state: GameState, seat: string): string {
  return `Warden of ${siteName(state, seat)}`;
}

/** Chance that one discovery also turns up a colony site, with bad-luck protection. */
export function siteChance(state: GameState): number {
  if (!unlocked(state, 'colonies')) return 0;
  const n = state.colonies.sites.length;
  const slow = TUNING.colony.siteRarity ** n;
  return Math.min(
    1,
    ((TUNING.colony.siteChance + TUNING.colony.sitePity * state.colonies.misses) / slow) *
      mult(state, 'colonySites') *
      (siteIs(state, 'drowned-bog') ? TUNING.sites.bogColonySites : 1),
  );
}

/** Roll for a colony site after a discovery. Returns the chronicle line, or null. */
export function rollSite(state: GameState, t: number, rand: () => number): string | null {
  if (!unlocked(state, 'colonies')) return null;
  if (rand() >= siteChance(state)) {
    state.colonies.misses++;
    return null;
  }
  state.colonies.misses = 0;
  const taken = new Set(state.colonies.sites.map((s) => s.kind));
  const fresh = SITE_KINDS.filter((k) => !taken.has(k.id));
  const pool = fresh.length ? fresh : SITE_KINDS;
  const kind = pool[Math.floor(rand() * pool.length) % pool.length];
  state.colonies.sites.push({ id: state.colonies.nextId++, kind: kind.id, foundAt: t, colony: null });
  return `The explorers found ${/^[AEIOU]/.test(kind.name) ? 'an' : 'a'} ${kind.name.toLowerCase()}, a place where a whole new warren could live. It needs a warden: move a named kobold to the seat in the Kobolds tab.`;
}

/** What founding the next colony costs. Each one costs more than the last. */
export function foundingCost(state: GameState): { kobolds: number; wood: number; stone: number; greens: number } {
  const founded = state.colonies.sites.filter((s) => s.colony).length;
  const k = TUNING.colony.costRise ** founded;
  const c = TUNING.colony.cost;
  return {
    kobolds: Math.round(c.kobolds * k),
    wood: Math.round(c.wood * k),
    stone: Math.round(c.stone * k),
    greens: Math.round(c.greens * k),
  };
}

/** Why a site can't be founded yet, or null. */
export function foundBlocked(state: GameState, siteId: number): string | null {
  const s = state.colonies.sites.find((x) => x.id === siteId);
  if (!s) return 'No such site.';
  if (s.colony) return 'Already founded.';
  if (!elderOf(state, siteSeat(s.id))) return 'It needs a warden first.';
  const c = foundingCost(state);
  const short: string[] = [];
  if (state.idle < c.kobolds) short.push(`${c.kobolds - state.idle} more idle kobold${c.kobolds - state.idle === 1 ? '' : 's'}`);
  if (state.res.wood < c.wood) short.push('wood');
  if (state.res.stone < c.stone) short.push('stone');
  if (state.res.greens < c.greens) short.push('greens');
  return short.length ? `Short of ${short.join(', ')}.` : null;
}

export function foundColony(state: GameState, siteId: number, t: number): string | null {
  if (foundBlocked(state, siteId)) return null;
  const s = state.colonies.sites.find((x) => x.id === siteId)!;
  const c = foundingCost(state);
  state.idle -= c.kobolds;
  state.res.wood -= c.wood;
  state.res.stone -= c.stone;
  state.res.greens -= c.greens;
  const [first, second] = bestFocuses(siteKind(s.kind));
  s.colony = { focus: first, second, pop: c.kobolds, foundedAt: t, sent: 0 };
  const w = elderOf(state, siteSeat(s.id))!;
  return `${fullName(w)} led ${c.kobolds} kobolds out to the ${siteKind(s.kind).name.toLowerCase()} to start a new warren.`;
}

/**
 * Change a colony's primary and secondary, free, any time. They must differ:
 * picking the other one's resource swaps the two.
 */
export function setFocus(state: GameState, siteId: number, focus: Focus, second?: Focus): boolean {
  const s = state.colonies.sites.find((x) => x.id === siteId);
  const c = s?.colony;
  if (!c || !FOCUSES.some((f) => f.id === focus)) return false;
  let next = second ?? c.second;
  if (!FOCUSES.some((f) => f.id === next)) return false;
  if (next === focus) next = c.focus === focus ? c.second : c.focus;
  if (next === focus) next = FOCUSES.find((f) => f.id !== focus)!.id;
  if (c.focus === focus && c.second === next) return false;
  c.focus = focus;
  c.second = next;
  return true;
}

/** Hours a new colony takes to grow as big as its site allows, from what founding it takes. */
export function hoursToFill(state: GameState, kind: SiteKind, from = foundingCost(state).kobolds): number {
  const room = Math.round(TUNING.colony.room * kind.room);
  return Math.max(0, room - from) / (TUNING.colony.growPerHour * kind.grow);
}

/** How many kobolds a colony can grow to. */
export function colonyRoom(state: GameState, siteId: number): number {
  const s = state.colonies.sites.find((x) => x.id === siteId);
  if (!s) return 0;
  return Math.round(
    TUNING.colony.room * siteKind(s.kind).room * (1 + TUNING.colony.sprawling * perkCountAt(state, siteSeat(s.id), 'sprawling')),
  );
}

function perkCountAt(state: GameState, seat: string, perk: string): number {
  const k = elderOf(state, seat);
  return k ? k.perks.filter((p) => p === perk).length : 0;
}

/** What a colony sends home per hour right now. */
/** Colonies send home more for a Jade dragon, Webbed feet and Jade terraces. */
export function lineColonies(state: GameState): number {
  return (
    (hasTrueForm(state, 'jade') ? TUNING.trueForms.jadeColonies : 1) *
    (1 + adaptBonus(state, 'webbed-feet', TUNING.adaptations.webbedColonies)) *
    mult(state, 'colonies')
  );
}

/** What a colony sends home: the warren's goods, plus research points and kobolds. */
export type ColonyGood = ResourceId | 'research' | 'kobolds';

/** One focus's output an hour for `workers` colony kobolds at a site (before the warden and the line). */
export function focusOutput(kind: SiteKind, focus: Focus, workers: number): Partial<Record<ColonyGood, number>> {
  const per = TUNING.colony.perKobold;
  const m = workers * kind.focus[focus];
  if (focus === 'copper') return kind.iron ? { copper: per.copper * m, iron: per.iron * m } : { copper: per.copper * m };
  return { [focus]: per[focus] * m };
}

/** What a colony sends home per hour right now: the primary's share of its kobolds, and the secondary's. */
export function colonyOutput(state: GameState, siteId: number, now = state.lastTick): Partial<Record<ColonyGood, number>> {
  const s = state.colonies.sites.find((x) => x.id === siteId);
  if (!s?.colony) return {};
  const kind = siteKind(s.kind);
  const m = s.colony.pop * elderBonus(state, siteSeat(s.id), now) * lineColonies(state);
  const P = TUNING.colony.primaryShare;
  const out: Partial<Record<ColonyGood, number>> = {};
  for (const [focus, share] of [
    [s.colony.focus, P],
    [s.colony.second, 1 - P],
  ] as const)
    for (const [k, n] of Object.entries(focusOutput(kind, focus, m * share))) out[k as ColonyGood] = (out[k as ColonyGood] ?? 0) + (n ?? 0);
  return out;
}

/** What every colony together sends home per hour. */
export function colonyIncome(state: GameState, now = state.lastTick): Partial<Record<ColonyGood, number>> {
  const out: Partial<Record<ColonyGood, number>> = {};
  for (const s of state.colonies.sites) {
    if (!s.colony) continue;
    for (const [res, n] of Object.entries(colonyOutput(state, s.id, now)))
      out[res as ColonyGood] = (out[res as ColonyGood] ?? 0) + (n ?? 0);
  }
  return out;
}

/** Kobolds a colony gains per hour. */
export function colonyGrowth(state: GameState, siteId: number): number {
  const s = state.colonies.sites.find((x) => x.id === siteId);
  if (!s?.colony) return 0;
  const room = colonyRoom(state, siteId);
  if (s.colony.pop >= room) return 0;
  return TUNING.colony.growPerHour * siteKind(s.kind).grow;
}

/** Every colony across all sites. */
export function colonyKobolds(state: GameState): number {
  return state.colonies.sites.reduce((a, s) => a + (s.colony ? Math.floor(s.colony.pop) : 0), 0);
}

/**
 * `hours` passing for every colony: it grows, and what it makes goes home
 * through `send` (so the warren's stores and the hoard get it).
 */
export function colonyStep(
  state: GameState,
  hours: number,
  now: number,
  send: (res: ResourceId, n: number) => void,
  research: (points: number) => void,
  kobold: () => boolean,
): string[] {
  const lines: string[] = [];
  if (!(hours > 0)) return lines;
  for (const s of state.colonies.sites) {
    if (!s.colony) continue;
    // a colony without its warden carries on, just without the bonus
    for (const [res, n] of Object.entries(colonyOutput(state, s.id, now))) {
      if (!n) continue;
      if (res === 'research') research(n * hours);
      else if (res === 'kobolds') {
        // grown kobolds walk home; the colony grows back. Without a free bed they wait (no more than one).
        let due = (s.colony.sent ?? 0) + n * hours;
        while (due >= 1 && kobold()) due -= 1;
        s.colony.sent = Math.min(due, 1);
      } else if (RESOURCES.some((r) => r.id === res)) send(res as ResourceId, n * hours);
    }
    const room = colonyRoom(state, s.id);
    // bigger than the site allows (its warden's Sprawling went with the warden): the extra kobolds move on
    if (s.colony.pop >= room + 1)
      lines.push(
        `${Math.floor(s.colony.pop - room)} kobold${Math.floor(s.colony.pop - room) === 1 ? '' : 's'} left the colony at the ${siteKind(s.kind).name.toLowerCase()}: without its warden it only has room for ${room}.`,
      );
    if (s.colony.pop > room) s.colony.pop = room;
    const before = Math.floor(s.colony.pop);
    s.colony.pop = Math.min(room, s.colony.pop + colonyGrowth(state, s.id) * hours);
    if (before < room && Math.floor(s.colony.pop) >= room)
      lines.push(`The colony at the ${siteKind(s.kind).name.toLowerCase()} has grown as big as the site allows: ${room} kobolds.`);
  }
  return lines;
}

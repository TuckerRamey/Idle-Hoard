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

export type Focus = 'food' | 'build' | 'metals';

export const FOCUSES: { id: Focus; name: string; text: string }[] = [
  { id: 'food', name: 'Food', text: 'grows greens and sends them home' },
  { id: 'build', name: 'Stone and wood', text: 'cuts stone and mushroom wood and sends them home' },
  { id: 'metals', name: 'Metals', text: 'digs copper (and iron, where there is some) for the hoard' },
];

export interface SiteKind {
  id: string;
  name: string;
  text: string;
  /** How well each focus works here (×). */
  focus: Record<Focus, number>;
  /** How many kobolds the colony can grow to (× the base). */
  room: number;
  /** How fast the colony grows (× the base). */
  grow: number;
  /** Iron alongside copper when the focus is metals. */
  iron?: boolean;
}

export const SITE_KINDS: SiteKind[] = [
  {
    id: 'flooded-cavern',
    name: 'Flooded cavern',
    text: 'Still water and soft moss everywhere. Food grows fast here, but there is little good stone.',
    focus: { food: 1.6, build: 0.6, metals: 0.8 },
    room: 1,
    grow: 1,
  },
  {
    id: 'dwarf-hall',
    name: 'Old dwarf hall',
    text: 'Carved halls the dwarves left behind. Fine stone, and old iron still in the walls.',
    focus: { food: 0.7, build: 1.6, metals: 1.1 },
    room: 1,
    grow: 1,
    iron: true,
  },
  {
    id: 'crystal-grotto',
    name: 'Crystal grotto',
    text: 'Glittering walls and narrow ledges. Rich in metal, but cramped.',
    focus: { food: 0.7, build: 0.8, metals: 1.7 },
    room: 0.7,
    grow: 0.8,
  },
  {
    id: 'fungal-forest',
    name: 'Fungal forest',
    text: 'Mushrooms the size of towers. Plenty of wood and food, and room to spread out.',
    focus: { food: 1.2, build: 1.3, metals: 0.6 },
    room: 1.3,
    grow: 1,
  },
  {
    id: 'warm-vents',
    name: 'Warm vents',
    text: 'Warm air rises from below. Kobolds love it here, and the colony grows fast and big.',
    focus: { food: 1, build: 0.9, metals: 0.9 },
    room: 1.5,
    grow: 1.8,
  },
];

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
  return Math.min(1, ((TUNING.colony.siteChance + TUNING.colony.sitePity * state.colonies.misses) / slow) * mult(state, 'colonySites') * (siteIs(state, 'drowned-bog') ? TUNING.sites.bogColonySites : 1));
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
  return { kobolds: Math.round(c.kobolds * k), wood: Math.round(c.wood * k), stone: Math.round(c.stone * k), greens: Math.round(c.greens * k) };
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
  const kind = siteKind(s.kind);
  const best = FOCUSES.reduce((a, f) => (kind.focus[f.id] > kind.focus[a.id] ? f : a));
  s.colony = { focus: best.id, pop: c.kobolds, foundedAt: t };
  const w = elderOf(state, siteSeat(s.id))!;
  return `${fullName(w)} led ${c.kobolds} kobolds out to the ${siteKind(s.kind).name.toLowerCase()} to start a new warren.`;
}

export function setFocus(state: GameState, siteId: number, focus: Focus): boolean {
  const s = state.colonies.sites.find((x) => x.id === siteId);
  if (!s?.colony || s.colony.focus === focus || !FOCUSES.some((f) => f.id === focus)) return false;
  s.colony.focus = focus;
  return true;
}

/** How many kobolds a colony can grow to. */
export function colonyRoom(state: GameState, siteId: number): number {
  const s = state.colonies.sites.find((x) => x.id === siteId);
  if (!s) return 0;
  return Math.round(TUNING.colony.room * siteKind(s.kind).room * (1 + TUNING.colony.sprawling * perkCountAt(state, siteSeat(s.id), 'sprawling')));
}

function perkCountAt(state: GameState, seat: string, perk: string): number {
  const k = elderOf(state, seat);
  return k ? k.perks.filter((p) => p === perk).length : 0;
}

/** What a colony sends home per hour right now. */
/** Colonies send home more for a Jade dragon, Webbed feet and Jade terraces. */
export function lineColonies(state: GameState): number {
  return (hasTrueForm(state, 'jade') ? TUNING.trueForms.jadeColonies : 1) * (1 + adaptBonus(state, 'webbed-feet', TUNING.adaptations.webbedColonies)) * mult(state, 'colonies');
}

export function colonyOutput(state: GameState, siteId: number, now = state.lastTick): Partial<Record<ResourceId, number>> {
  const s = state.colonies.sites.find((x) => x.id === siteId);
  if (!s?.colony) return {};
  const kind = siteKind(s.kind);
  const per = TUNING.colony.perKobold;
  const m = s.colony.pop * kind.focus[s.colony.focus] * elderBonus(state, siteSeat(s.id), now) * lineColonies(state);
  switch (s.colony.focus) {
    case 'food':
      return { greens: per.greens * m };
    case 'build':
      return { wood: per.wood * m, stone: per.stone * m };
    case 'metals':
      return kind.iron ? { copper: per.copper * m, iron: per.iron * m } : { copper: per.copper * m };
  }
}

/** What every colony together sends home per hour. */
export function colonyIncome(state: GameState, now = state.lastTick): Partial<Record<ResourceId, number>> {
  const out: Partial<Record<ResourceId, number>> = {};
  for (const s of state.colonies.sites) {
    if (!s.colony) continue;
    for (const [res, n] of Object.entries(colonyOutput(state, s.id, now))) out[res as ResourceId] = (out[res as ResourceId] ?? 0) + (n ?? 0);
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
export function colonyStep(state: GameState, hours: number, now: number, send: (res: ResourceId, n: number) => void): string[] {
  const lines: string[] = [];
  if (!(hours > 0)) return lines;
  for (const s of state.colonies.sites) {
    if (!s.colony) continue;
    // a colony without its warden carries on, just without the bonus
    for (const [res, n] of Object.entries(colonyOutput(state, s.id, now))) if (n && RESOURCES.some((r) => r.id === res)) send(res as ResourceId, n * hours);
    const room = colonyRoom(state, s.id);
    const before = Math.floor(s.colony.pop);
    s.colony.pop = Math.min(room, s.colony.pop + colonyGrowth(state, s.id) * hours);
    if (before < room && Math.floor(s.colony.pop) >= room) lines.push(`The colony at the ${siteKind(s.kind).name.toLowerCase()} has grown as big as the site allows: ${room} kobolds.`);
  }
  return lines;
}

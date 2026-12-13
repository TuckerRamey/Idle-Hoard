// Colony site kinds, their focuses, and the seats their wardens hold. Split
// from colonies.ts so naming kobolds' seats doesn't depend on running colonies.

import { nth } from './dice';
import type { GameState } from './state';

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

export function siteKind(id: string): SiteKind {
  return SITE_KINDS.find((k) => k.id === id) ?? nth(SITE_KINDS, 0);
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

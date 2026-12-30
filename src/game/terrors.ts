// Terrors. The land around the warren is explored one ring at a time, and
// kobolds count the rings by how frightened they are: the further from home,
// the higher the terror. Each ring is wider than the last, so it hides more
// finds, and each find there takes more exploring and is richer. Where the
// explorers have got to follows from the run's finds alone, so nothing here
// is saved, and every run starts again next to home.

import type { DiscoveryKind } from './data';
import { carveFear } from './fears';
import type { GameState } from './state';
import { TUNING } from './tuning';
import { ordinal } from './words';

interface TerrorDef {
  /** As it reads mid-sentence. */
  name: string;
  /** Where in it a find can be, after the find's kind. */
  places: string[];
  /** A new fear for the wall the first time kobolds get this far (none next to home). */
  fear?: string;
  /** Said when all of it has been found. */
  mapped: string;
}

const TERRORS: TerrorDef[] = [
  {
    name: 'the Near Tunnels',
    places: ['under the Drip', 'past the Long Crawl', 'behind the Grinning Rock', 'by the Black Pool', 'beyond the Narrow Bit'],
    mapped: 'The explorers came back with a map of the Near Tunnels. Home is in the middle, drawn very large.',
  },
  {
    name: 'the Old Workings',
    places: [
      'below the old dwarf stair',
      'at the bottom of the Chute',
      'behind the Propped Door',
      'under the Rusty Winch',
      'in the Collapsed Bit',
    ],
    fear: 'whoever left the lamp on',
    mapped: "The explorers came back with a map of the Old Workings. It's mostly arrows and a drawing of a spider.",
  },
  {
    name: 'the Far Tunnels',
    places: ['in the Echo Hall', 'near the Hot Wall', 'past the Wrong Turn', 'under the Low Whistle', 'where the String Ran Out'],
    fear: 'the place where the tunnel breathes',
    mapped: 'The explorers came back with a map of the Far Tunnels. One tunnel is only labelled "no".',
  },
  {
    name: 'the Underways',
    places: ['in the Fungus Deeps', 'by the Road Nobody Built', 'under the Ninth Arch', 'beside the Slow River', 'at the Empty Tollgate'],
    fear: 'the toll keeper who is not there',
    mapped: 'The explorers came back with a map of the Underways. They say the roads were there first, and the rock came after.',
  },
  {
    name: 'the Hollow Hills',
    places: [
      'under the Upside-down Tree',
      'in the Humming Barrow',
      'behind the Green Door',
      'below the Long Table',
      'by the Hill That Is Looking',
    ],
    fear: 'music from under the hill',
    mapped: 'The explorers came back with a map of the Hollow Hills. They were gone an afternoon, and say it was a year.',
  },
  {
    name: 'the Wilds Below',
    places: [
      'in the Glowing Thicket',
      'past the Big Footprint',
      'under the Nest',
      'by the Bones of Something',
      'at the Edge of the Lamplight',
    ],
    fear: 'the footprint that was there yesterday, but closer',
    mapped: "The explorers came back with a map of the Wilds Below. It has bite marks, and they aren't kobold ones.",
  },
];

/** Past the last named ring, they all look alike from inside a hood. */
const BEYOND = ['past the Last Lamp', 'in the Big Nothing', 'under the Weight of It All', 'by the Second Horizon', 'where the Map Stops'];

export interface Terror {
  /** How many terrors out, from 1. */
  n: number;
  name: string;
  /** Finds made here, and how many it hides in all. */
  found: number;
  size: number;
}

/** How many finds terror `n` hides: by its area, so 1, 3, 5, 7... times the first. */
export function terrorSize(n: number): number {
  return TUNING.terrorFinds * (2 * n - 1);
}

/** Which terror the explorers are in once a run has made `finds` finds. */
export function terrorNumber(finds: number): number {
  // n whole rings make a circle of n² times the first's finds
  return Math.floor(Math.sqrt(finds / TUNING.terrorFinds) + 1e-9) + 1;
}

export function terrorName(n: number): string {
  return TERRORS[n - 1]?.name ?? `the ${ordinal(n)} reach`;
}

/** Places in terror `n` a find can turn up. */
export function terrorPlaces(n: number): string[] {
  return TERRORS[n - 1]?.places ?? BEYOND;
}

/** The terror being explored now. */
export function terrorNow(state: GameState): Terror {
  const n = terrorNumber(state.explore.found);
  return { n, name: terrorName(n), found: state.explore.found - TUNING.terrorFinds * (n - 1) ** 2, size: terrorSize(n) };
}

/** A find's cost in exploring points in terror `n`, before anything that makes finds turn up sooner. */
export function terrorCost(n: number): number {
  return TUNING.discoveryPoints * TUNING.terrorRise ** (n - 1);
}

/** How much richer finds are in terror `n` than next to home. */
export function terrorRichness(n: number): number {
  return TUNING.terrorGrowth ** (n - 1);
}

/** How often a kind of find turns up in terror `n`, against the others: copper gets rarer further out, platinum and gems commoner. */
export function terrorWeight(kind: DiscoveryKind, n: number): number {
  return kind.weight * (TUNING.terrorOdds[kind.id] ?? 1) ** (n - 1);
}

/** The explorers have just finished terror `n - 1` and set out for `n`. Returns chronicle lines. */
export function reachTerror(state: GameState, n: number, t: number): string[] {
  const done =
    TERRORS[n - 2]?.mapped ?? `The explorers came back with a map of ${terrorName(n - 1)}. It is a big circle with "sorry" written in it.`;
  const out = [`${done} They are ${n} terrors out now, in ${terrorName(n)}.`];
  const fear = TERRORS[n - 1]?.fear;
  if (fear && carveFear(state, fear, terrorName(n), t))
    out.push(`The first explorers to see ${terrorName(n)} carved a new fear on the wall: fear of ${fear}.`);
  return out;
}

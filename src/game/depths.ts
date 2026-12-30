// The Depths (plan section 6, step 6): an underdark below the surface sites.
// The Deep gate grand work opens it, for a line holding enough adaptations at
// rank 2, one of them Fire-hardened. A Depths warren never moves the eras or
// generations on: it takes its parent's place in the Line. Nobody wanders in,
// so it starts with a founding band and grows from its brood room. Every
// danger is worse down there and grows with each depth, and kobolds eat more.

import { nth, must } from './dice';
import { DEEP_TARGETS, type TargetDef } from './data';
import { mult } from './research';
import type { GameState } from './state';
import { depthOf } from './state';
import { TUNING } from './tuning';
import { workDone } from './works';

const D = TUNING.depths;

/** Does the line (this bloodline) qualify to settle in the Depths? */
export function deepLine(bloodline: Record<string, number>): boolean {
  const strong = Object.entries(bloodline).filter(([id, r]) => ADAPTATION_IDS.has(id) && r >= D.rank);
  return strong.length >= D.adaptations && (bloodline['fire-hardened'] ?? 0) >= D.rank;
}
// written out so this file needn't import sites (which imports it)
const ADAPTATION_IDS = new Set(['fire-hardened', 'webbed-feet', 'rune-marked', 'lava-blooded', 'storm-born', 'darksight', 'gills']);

/** Can a warren of this era and bloodline settle in the Depths? */
export function depthsOpen(state: GameState, era: number, bloodline: Record<string, number>): boolean {
  return workDone(state, 'gate') && era >= 3 && deepLine(bloodline);
}

/** Every danger down here: ×1.5 at depth 1 and ×1.2 more a depth. */
export function depthDanger(state: GameState, depth = depthOf(state)): number {
  if (depth <= 0) return 1;
  // Darksight: the line sees in the dark (read straight off the bloodline, so this file needn't import sites)
  const r = Math.min(3, state.legacy.bloodline.darksight ?? 0);
  return D.danger * D.dangerRise ** (depth - 1) * (1 - (r ? nth(TUNING.adaptations.darksight, r - 1) : 0));
}

/** Kobolds eat ×1.1 more a depth below the first. */
export function depthEat(state: GameState, depth = depthOf(state)): number {
  return depth > 0 ? D.eatRise ** (depth - 1) : 1;
}

/** Legacy points ×(1 + 0.25 × the depth reached). */
export function depthPoints(state: GameState): number {
  return 1 + D.pointsPerDepth * depthOf(state);
}

/** Which band a depth is in: 0 fungal deep, 1 sunless sea, 2 buried city, 3 magma roots, then round again. */
export function bandOf(depth: number): number {
  return Math.floor((Math.max(1, depth) - 1) / D.band) % BANDS.length;
}

export const BANDS = ['The fungal deep', 'The sunless sea', 'The buried city', 'The magma roots'];

/** Each band swaps two starting rooms for its own (the buried city's brood room has more space instead of a second). */
const BAND_ROOMS: Record<string, string>[] = [
  { fields: 'mushroom-farm', grove: 'spore-cellar' },
  { pens: 'fish-weirs', quarry: 'pumps' },
  { quarry: 'salvage-pits' },
  { grove: 'heat-forge', quarry: 'ash-pits' },
];

/** The Depths' starting rooms at a depth: the usual five and the brood room, with the band's own swapped in. */
export function depthRooms(depth: number): string[] {
  const swap = nth(BAND_ROOMS, bandOf(depth));
  return ['fields', 'pens', 'grove', 'quarry', 'expedition', 'brood'].map((id) => swap[id] ?? id);
}

/** A new Depths warren: the founding band, a den with beds for them, at this depth (its rooms already settled). */
export function enterDepths(state: GameState, depth = 1) {
  state.legacy.depth = Math.max(1, Math.floor(depth));
  digDepthRooms(state);
  state.idle += D.foundingBand;
  const den = must(state.rooms.den, 'the den');
  den.size = Math.max(den.size, D.foundingBand * TUNING.pacesPerBed);
}

/** Fresh Depths rooms after settling: the greens room big enough for the band, the pumps for their pumpers. (The buried city's brood room gets twice the den's space: see subSpace.) */
export function digDepthRooms(state: GameState) {
  for (const id of depthRooms(state.legacy.depth)) {
    const r = state.rooms[id];
    if (!r) continue;
    if (id === 'fields' || id === 'mushroom-farm') r.size = Math.max(r.size, D.fieldsStart);
    // the pumps start big enough for the pumpers that keep the sunless sea out
    if (id === 'pumps') r.size = Math.max(r.size, D.pumpers * TUNING.pacesPerWorker);
  }
}

// ---------- going down ----------

/** The dragon's size a depth asks for. */
export function goalSize(depth: number): number {
  return D.goalSize + D.goalPerDepth * (Math.max(1, depth) - 1);
}

/** Exploring points to find the next stair down from a depth. */
export function stairCost(state: GameState, depth = depthOf(state)): number {
  return D.stairPoints * D.stairRise ** (Math.max(1, depth) - 1) * mult(state, 'stair');
}

/** Has this warren finished its depth: the dragon big enough, and the stair found? */
export function depthDone(state: GameState): boolean {
  return depthOf(state) > 0 && state.legacy.stairFound && state.dragon.size >= goalSize(depthOf(state)) - 1e-9;
}

/** Explorers' points also go toward the next stair. Returns a chronicle line when it's found. */
export function stairStep(state: GameState, points: number): string | null {
  const leg = state.legacy;
  if (depthOf(state) === 0 || leg.stairFound || !(points > 0)) return null;
  leg.stairPts += points;
  if (leg.stairPts < stairCost(state)) return null;
  leg.stairFound = true;
  return `The explorers found a stair going down, cut into the rock by someone with very small feet a very long time ago. It goes to depth ${depthOf(state) + 1}.`;
}

/** The first top-of-band depth at or above `depth` (1, 4, 7...). */
export function bandTop(depth: number): number {
  return Math.floor((Math.max(1, depth) - 1) / D.band) * D.band + 1;
}

/** Relics held: a fight's kobolds ×1.1 each, on every line. */
export function relicMight(state: GameState): number {
  return D.relicMight ** state.legacy.relics.length;
}

/** Do the kobolds know how to make adamantite? A relic from adamantiteDepth or deeper taught it, for every line. */
export function adamantiteKnown(state: GameState): boolean {
  return state.legacy.relics.some((d) => d >= D.adamantiteDepth);
}

/** Rich seams: discoveries down here hold more... */
export function seamSize(state: GameState): number {
  return 1 + D.seamsSize * depthOf(state);
}

/** ...and are worked faster. */
export function seamSpeed(state: GameState): number {
  return 1 + D.seamsSpeed * depthOf(state);
}

/** A depth finished for the first time ever is a relic. Returns chronicle lines. */
export function depthsStep(state: GameState): string[] {
  const d = depthOf(state);
  if (!d || !depthDone(state) || state.legacy.relics.includes(d)) return [];
  const knew = adamantiteKnown(state);
  state.legacy.relics.push(d);
  const recipe =
    !knew && adamantiteKnown(state)
      ? ' Scratched on its back is how to make adamantite: a pinch of black dust, a lot of iron, and a very hot dragon. Every warren can make it from now on.'
      : '';
  return [
    `The kobolds brought back something from depth ${d} that nobody has ever held before: a relic. Kobolds of every line will fight a little harder for knowing it exists.${recipe}`,
  ];
}

// ---------- deep places to raid ----------

/** The world's danger at a depth, before Darksight (deep places don't care how well the kobolds see). */
export function dangerAt(depth: number): number {
  return D.danger * D.dangerRise ** (Math.max(1, depth) - 1);
}

/** The depth a deep place sits at in this lap of its band, or 0 if the warren isn't in that band. */
export function placeDepth(state: GameState, target: TargetDef): number {
  const d = depthOf(state);
  if (!target.deep || !d || bandOf(d) !== target.deep.band) return 0;
  return bandTop(d) + target.deep.slot;
}

/** A deep place's strength and loot: × the danger where it sits ÷ the first depth's (its own band's first lap if the warren isn't there). */
export function deepScale(state: GameState, target: TargetDef): number {
  if (!target.deep) return 1;
  const at = placeDepth(state, target) || target.deep.band * D.band + 1 + target.deep.slot;
  return dangerAt(at) / D.danger;
}

/** Why a place can't be reached from where the warren is, or null. */
export function reachBlocked(state: GameState, target: TargetDef): string | null {
  const d = depthOf(state);
  if (target.guarded) return null;
  if (!target.deep) return d ? 'No surface place can be reached from the Depths.' : null;
  if (!d) return 'Only reached from the Depths.';
  const at = placeDepth(state, target);
  if (!at) return `In ${nth(BANDS, target.deep.band).toLowerCase()}, not this band.`;
  if (at > d) return `Deeper down: reached from depth ${at}.`;
  return null;
}

/** The deep places of the warren's band: its own depth's and those above it in the band, then the ones below, still out of reach. */
export function deepPlaces(state: GameState): TargetDef[] {
  const d = depthOf(state);
  return d ? DEEP_TARGETS.filter((t) => t.deep!.band === bandOf(d)) : [];
}

// ---------- the look and feel ----------

/** Ways the Depths take kobolds, by band, for the fear wall. */
const DEEP_FEARS = [
  ['the spore-fog', 'a puffball bursting', 'the dark'],
  ['the black water rising', 'something with no eyes', 'the dark'],
  ['a street giving way', "the buried city's old traps", 'the dark'],
  ['a lava tube opening', 'the heat', 'the dark'],
];

/** The band's own fears, added to a discovery's own down here. */
export function deepFears(state: GameState): string[] {
  return nth(DEEP_FEARS, bandOf(state.legacy.depth));
}
